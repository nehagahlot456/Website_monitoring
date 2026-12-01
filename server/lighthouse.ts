import * as dns from "node:dns";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
// Lighthouse's own desktop preset (throttling, screen emulation, user agent) — using this
// instead of a hand-rolled one is what keeps our numbers in line with Chrome DevTools/PSI.
import desktopConfig from "lighthouse/core/config/desktop-config.js";
import { computeMedianRun, filterToValidRuns } from "lighthouse/core/lib/median-run.js";
import type { Strategy } from "../src/types/performance.ts";
import { degradedRuns } from "./conditions.ts";
import { checkRedirects } from "./ssrf.ts";
import type { LighthouseResult } from "./mapLighthouse.ts";
import { domainNotFound, lighthouseProblem, lookupFailed, type UrlProblem } from "./urlProblems.ts";

export class LighthouseRunError extends Error {
  /** Short heading for the error screen, when the problem is with the URL itself */
  readonly title?: string;
  /** A corrected URL to offer instead (e.g. a ".con" typo fixed to ".com") */
  readonly suggestion?: string;

  constructor(message: string, problem?: Omit<UrlProblem, "message">) {
    super(message);
    this.title = problem?.title;
    this.suggestion = problem?.suggestion;
  }

  static from(problem: UrlProblem) {
    return new LighthouseRunError(problem.message, problem);
  }
}
/** Thrown when the request was cancelled (e.g. the client disconnected) — never sent to a client. */
export class LighthouseAbortedError extends Error {}

// A cloud-synced project folder (OneDrive, Dropbox, ...) can briefly lock a
// just-deleted directory while it scans it, so Chrome's per-run profile lives
// in the OS temp dir instead — never inside the project tree.
const PROFILES_ROOT = process.env.CHROME_PROFILES_DIR ?? path.join(os.tmpdir(), "perfscope-chrome-profiles");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const DNS_TIMEOUT_MS = 5000;

// A single lab run is one noisy sample: back-to-back runs of the same page routinely differ by
// 20–40% on FCP/LCP (on google.com, LCP swings between ~0.7s and ~1.1s depending on which run you
// get). Lighthouse's own guidance is to run several times and report the median run, which is
// what makes our numbers repeatable instead of whatever one run happened to land on.
// https://github.com/GoogleChrome/lighthouse/blob/main/docs/variability.md
const RUNS_PER_ANALYSIS = Math.max(1, Math.floor(Number(process.env.LIGHTHOUSE_RUNS) || 5));

// Runs taken while the machine or network was degraded are replaced by up to this many extra runs.
const MAX_EXTRA_RUNS = 3;
// The fewest clean runs the median may be picked from; with fewer, every run is used (and flagged).
const MIN_CLEAN_RUNS = 3;

export interface LighthouseRuns {
  /** The median run — the one whose score and metrics are reported */
  median: LighthouseResult;
  /** The runs the median was picked from, so the report can show how much the metrics varied */
  runs: LighthouseResult[];
  /** Runs left out because the machine or network was degraded while they ran */
  discarded: number;
}

/**
 * Fails fast for a domain that plainly doesn't exist, instead of letting Chrome spend up to
 * a minute retrying navigation before Lighthouse finally reports a runtime error.
 */
async function checkHostResolves(url: URL): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), DNS_TIMEOUT_MS);
  });
  try {
    await Promise.race([dns.promises.lookup(url.hostname), timeout]);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // ENOTFOUND/ENODATA: DNS answered, and the name doesn't exist. Anything else (EAI_AGAIN, a
    // timeout) means DNS couldn't be asked — a connection problem here, not a bad URL.
    const notFound = code === "ENOTFOUND" || code === "ENODATA";
    throw LighthouseRunError.from(notFound ? await domainNotFound(url) : lookupFailed(url.hostname));
  } finally {
    clearTimeout(timer);
  }
}

/** Removes any profile dirs left behind by runs that were killed or crashed before cleaning up. */
export function sweepStaleProfiles() {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(PROFILES_ROOT, { withFileTypes: true });
  } catch {
    return; // nothing to sweep yet
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      fs.rmSync(path.join(PROFILES_ROOT, entry.name), { recursive: true, force: true });
    } catch {
      /* still locked by a running instance — leave it for next time */
    }
  }
}

/** Launches a fresh headless Chrome and runs one Lighthouse performance audit against `url`. */
async function runLighthouseOnce(
  url: string,
  strategy: Strategy,
  signal?: AbortSignal,
): Promise<LighthouseResult> {
  if (signal?.aborted) throw new LighthouseAbortedError("Analysis was cancelled.");

  const chromeFlags = ["--headless=new", "--disable-gpu", "--disable-dev-shm-usage"];
  // Sandboxed/containerized hosts often can't create the setuid sandbox Chrome wants.
  if (process.env.CHROME_NO_SANDBOX === "1") chromeFlags.push("--no-sandbox");

  fs.mkdirSync(PROFILES_ROOT, { recursive: true });
  const userDataDir = fs.mkdtempSync(path.join(PROFILES_ROOT, "run-"));

  let chrome: chromeLauncher.LaunchedChrome;
  try {
    chrome = await chromeLauncher.launch({
      chromeFlags,
      chromePath: process.env.CHROME_PATH,
      userDataDir,
    });
  } catch (err) {
    throw new LighthouseRunError(
      `Could not launch Chrome (${err instanceof Error ? err.message : String(err)}). ` +
        "Set CHROME_PATH to a Chrome/Chromium executable, or CHROME_NO_SANDBOX=1 if running in a container.",
    );
  }

  // If the client goes away mid-audit (e.g. React StrictMode's mount→cleanup→remount in dev,
  // or someone navigating away), killing Chrome is what actually stops the in-flight run —
  // aborting the client's fetch does nothing to the server-side work already underway.
  const onAbort = () => void chrome.kill();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    // Mobile uses lighthouse:default as-is (already Moto G Power emulation + Slow 4G + 4x CPU
    // throttling — the same profile DevTools' mobile audit and PageSpeed Insights use). Desktop
    // needs its own config, not just a formFactor override, or it inherits the mobile network/
    // CPU throttling and mobile user agent, which is the real Lighthouse behavior but not what
    // "desktop" should mean here.
    // onlyAudits adds the console-errors check on top of the performance audits (Lighthouse runs
    // both), without the rest of the best-practices category.
    const runnerResult = await lighthouse(
      url,
      {
        logLevel: "error",
        output: "json",
        onlyCategories: ["performance"],
        onlyAudits: ["errors-in-console"],
        port: chrome.port,
      },
      strategy === "desktop" ? desktopConfig : undefined,
    );

    if (signal?.aborted) throw new LighthouseAbortedError("Analysis was cancelled.");
    if (!runnerResult?.lhr) {
      throw new LighthouseRunError("Lighthouse did not return a report for this page.");
    }
    const lhr = runnerResult.lhr as unknown as LighthouseResult;
    if (lhr.runtimeError) {
      const { code, message } = lhr.runtimeError;
      const problem = await lighthouseProblem(code, message, new URL(url));
      throw problem ? LighthouseRunError.from(problem) : new LighthouseRunError(message);
    }
    return lhr;
  } catch (err) {
    // Killing Chrome above makes the in-flight CDP calls reject with an unhelpful protocol
    // error — if this was actually a cancellation, report it as one instead.
    if (signal?.aborted) throw new LighthouseAbortedError("Analysis was cancelled.");
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await chrome.kill();
    // chrome-launcher only auto-cleans profile dirs it generated itself, not ones we pass in.
    // Windows can hold a file lock for a moment after the process exits, so retry with backoff.
    // Best-effort either way: a lingering lock here should never turn a successful audit into an error.
    let removed = false;
    for (let attempt = 0; attempt < 3 && !removed; attempt++) {
      if (attempt > 0) await sleep(300 * attempt);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        removed = true;
      } catch {
        /* retry */
      }
    }
    if (!removed) console.warn(`[lighthouse] left profile dir behind (locked): ${userDataDir}`);
  }
}

/**
 * Runs the audit RUNS_PER_ANALYSIS times, each in a fresh Chrome, replaces runs taken under
 * degraded conditions with extra runs, and picks the median of the clean ones.
 */
async function runLighthouseNow(url: string, strategy: Strategy, signal?: AbortSignal): Promise<LighthouseRuns> {
  if (signal?.aborted) throw new LighthouseAbortedError("Analysis was cancelled.");
  await checkHostResolves(new URL(url));
  // Follows redirects hop by hop, refusing any that lead to a private address (SSRF), and warms the
  // site up so the first timed run doesn't pay for cold DNS, TLS and caches.
  const redirectProblem = await checkRedirects(url, signal);
  if (redirectProblem) throw LighthouseRunError.from(redirectProblem);

  const runs: LighthouseResult[] = [];
  for (let i = 0; i < RUNS_PER_ANALYSIS; i++) {
    runs.push(await runLighthouseOnce(url, strategy, signal));
  }
  // Replace each degraded run with a fresh one until there are enough clean runs (or the cap).
  for (let extra = 0; extra < MAX_EXTRA_RUNS && runs.length - degradedRuns(runs).size < RUNS_PER_ANALYSIS; extra++) {
    runs.push(await runLighthouseOnce(url, strategy, signal));
  }

  const degraded = degradedRuns(runs);
  const clean = runs.filter((r) => !degraded.has(r));
  const used = clean.length >= Math.min(MIN_CLEAN_RUNS, RUNS_PER_ANALYSIS) ? clean : runs;

  // The median run (closest to the median FCP and TTI), not a per-metric median, so the score
  // and every metric shown still come from one real, internally consistent run.
  const lhrs = used as unknown as Parameters<typeof computeMedianRun>[0];
  const valid = filterToValidRuns(lhrs);
  const medianRun = (valid.length > 0 ? computeMedianRun(valid) : lhrs[0]) as unknown as LighthouseResult;
  return { median: medianRun, runs: used, discarded: runs.length - used.length };
}

// Lighthouse tracks each run's progress in process-global performance marks (see `marky` in its
// dependency tree), so two audits executing at once in this process corrupt each other's timing
// data and crash — queuing them is what actually fixes that, not just what's convenient. This
// matters even outside dev: two different visitors analyzing at the same moment would hit the
// same bug in production.
let queueTail: Promise<unknown> = Promise.resolve();

/** Runs a Lighthouse audit, queued behind any run already in progress in this process. */
export function runLighthouse(url: string, strategy: Strategy, signal?: AbortSignal): Promise<LighthouseRuns> {
  const run = queueTail.then(
    () => runLighthouseNow(url, strategy, signal),
    () => runLighthouseNow(url, strategy, signal), // a previous run's failure shouldn't jam the queue
  );
  queueTail = run.catch(() => {});
  return run;
}
