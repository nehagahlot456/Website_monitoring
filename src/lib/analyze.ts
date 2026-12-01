import { mockPerformance } from "../data/mockPerformance";
import type { PerformanceResult, ReportContext, Strategy } from "../types/performance";

export { describeUrlProblem, normalizeUrl } from "./normalizeUrl";

export function demoResult(url: string, strategy: Strategy): PerformanceResult {
  return {
    ...mockPerformance,
    url,
    strategy,
    fetchedAt: new Date().toISOString(),
    isDemo: true,
  };
}

export class AnalyzeError extends Error {
  /** Heading for the error screen when the backend knows what's wrong with the URL */
  readonly title?: string;
  /** A corrected URL to offer instead (e.g. a ".con" typo fixed to ".com") */
  readonly suggestion?: string;

  constructor(message: string, details?: { title?: string; suggestion?: string }) {
    super(message);
    this.title = details?.title;
    this.suggestion = details?.suggestion;
  }
}

/** The session is missing or expired — the caller should send the user to the login page. */
export class AuthRequiredError extends AnalyzeError {
  constructor() {
    super("Your session has expired. Please log in again.");
  }
}

/**
 * Asks the PerfScope backend to run a real Lighthouse audit (backend/server/lighthouse.ts
 * launches headless Chrome and drives it) and returns the mapped result.
 */
const BACKEND_UNREACHABLE_MESSAGE =
  "Can't reach the PerfScope backend. Make sure it's running — `npm run dev` starts " +
  "both the frontend and backend together (or run `npm run dev:server` in a second terminal).";

class BackendUnreachableError extends AnalyzeError {
  constructor() {
    super(BACKEND_UNREACHABLE_MESSAGE);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

async function attemptAnalyze(url: string, strategy: Strategy, signal?: AbortSignal): Promise<PerformanceResult> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, strategy }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new BackendUnreachableError();
  }

  if (!res.ok) {
    if (res.status === 401) throw new AuthRequiredError();
    // A bare 502/503/504 with no JSON body means Vite's dev proxy (or a reverse proxy in
    // front of the backend) couldn't reach the backend at all — not an error *from* it.
    if ([502, 503, 504].includes(res.status) && !res.headers.get("content-type")?.includes("json")) {
      throw new BackendUnreachableError();
    }
    let message = `Analysis failed (${res.status})`;
    let details: { title?: string; suggestion?: string } = {};
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
      details = { title: body?.title, suggestion: body?.suggestion };
    } catch {
      /* keep default message */
    }
    throw new AnalyzeError(message, details);
  }

  return (await res.json()) as PerformanceResult;
}

// The backend can take a beat to come up after the dev server starts (see the Vite plugin in
// vite.config.ts), so a handful of "unreachable" attempts are retried before giving up — this
// keeps a brief startup race from surfacing as a scary error on the very first analysis.
const UNREACHABLE_RETRIES = 4;
const UNREACHABLE_RETRY_DELAY_MS = 750;

export async function analyzeUrl(
  url: string,
  strategy: Strategy,
  signal?: AbortSignal,
): Promise<PerformanceResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await attemptAnalyze(url, strategy, signal);
    } catch (err) {
      if (!(err instanceof BackendUnreachableError) || attempt >= UNREACHABLE_RETRIES) throw err;
      await sleep(UNREACHABLE_RETRY_DELAY_MS, signal);
    }
  }
}

/** Loads a previously saved report from the database. */
export async function fetchReport(id: number, signal?: AbortSignal): Promise<PerformanceResult> {
  let res: Response;
  try {
    res = await fetch(`/api/analyses/${id}`, { signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new BackendUnreachableError();
  }
  if (res.status === 401) throw new AuthRequiredError();
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new AnalyzeError(data?.error ?? `Couldn't load this report (${res.status})`);
  return data as PerformanceResult;
}

/** Loads the other saved scans of a report's URL (trends, device comparison). Never throws. */
export async function fetchReportContext(id: number, signal?: AbortSignal): Promise<ReportContext | null> {
  try {
    const res = await fetch(`/api/analyses/${id}/context`, { signal });
    return res.ok ? ((await res.json()) as ReportContext) : null;
  } catch {
    return null;
  }
}
