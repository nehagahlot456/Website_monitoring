import type {
  FieldData,
  FieldDataResult,
  FieldMetric,
  FieldMetricKey,
  MetricKey,
  PsiLab,
  PsiLabResult,
  Rating,
  Strategy,
} from "../src/types/performance.ts";
import type { LighthouseResult } from "./mapLighthouse.ts";
import { isBotCheckPage } from "./urlProblems.ts";

// Real-user (field) data comes from Google's PageSpeed Insights API, which serves the Chrome UX
// Report: how real Chrome users experienced the page over the last 28 days. It's the only source
// of INP (which needs real interactions) and the same data PSI and Search Console show. The API is
// free, but Google no longer allows any unkeyed requests, so without PAGESPEED_API_KEY this is
// skipped and the report says how to turn it on.
//
// The same response also carries PSI's own lab audit (`lighthouseResult`): one Lighthouse run on
// Google's servers — the score people see on pagespeed.web.dev. It costs no extra request, so it's
// kept too, to show next to PerfScope's score and explain any gap between them.
const API_URL = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

// PSI runs its own Lighthouse audit before answering, which can take a while on slow pages. It
// runs alongside our local runs, so this only needs to stay under their total time.
const TIMEOUT_MS = 120_000;

// PSI's field metric ids → ours. CLS comes back multiplied by 100.
const PSI_METRICS: Record<string, { key: FieldMetricKey; scale: number }> = {
  LARGEST_CONTENTFUL_PAINT_MS: { key: "lcp", scale: 1 },
  INTERACTION_TO_NEXT_PAINT: { key: "inp", scale: 1 },
  CUMULATIVE_LAYOUT_SHIFT_SCORE: { key: "cls", scale: 100 },
  FIRST_CONTENTFUL_PAINT_MS: { key: "fcp", scale: 1 },
  EXPERIMENTAL_TIME_TO_FIRST_BYTE: { key: "ttfb", scale: 1 },
};

const CATEGORY_RATING: Record<string, Rating> = { FAST: "good", AVERAGE: "warning", SLOW: "poor" };

interface PsiMetric {
  percentile?: number;
  category?: string;
  distributions?: Array<{ proportion?: number }>;
}

interface PsiLoadingExperience {
  metrics?: Record<string, PsiMetric>;
  origin_fallback?: boolean;
}

interface PsiResponse {
  loadingExperience?: PsiLoadingExperience;
  originLoadingExperience?: PsiLoadingExperience;
  lighthouseResult?: LighthouseResult;
  error?: { code?: number; message?: string };
}

function mapExperience(experience: PsiLoadingExperience | undefined): FieldData["metrics"] | null {
  const metrics: FieldData["metrics"] = {};
  for (const [id, raw] of Object.entries(experience?.metrics ?? {})) {
    const known = PSI_METRICS[id];
    const rating = CATEGORY_RATING[raw.category ?? ""];
    if (!known || raw.percentile === undefined || !rating) continue;
    const [good = 0, needsImprovement = 0, poor = 0] = (raw.distributions ?? []).map((d) => d.proportion ?? 0);
    const metric: FieldMetric = { p75: raw.percentile / known.scale, rating, distribution: [good, needsImprovement, poor] };
    metrics[known.key] = metric;
  }
  return Object.keys(metrics).length > 0 ? metrics : null;
}

// The lab metrics PSI's audit reports, by the Lighthouse audit each comes from.
const LAB_AUDITS: Partial<Record<MetricKey, string>> = {
  lcp: "largest-contentful-paint",
  cls: "cumulative-layout-shift",
  fcp: "first-contentful-paint",
  ttfb: "server-response-time", 
  speedIndex: "speed-index",
  tbt: "total-blocking-time",
};

function mapLab(lhr: LighthouseResult | undefined): PsiLabResult {
  if (!lhr) return { status: "error", message: "PageSpeed Insights didn't return a lab result." };
  if (lhr.runtimeError) {
    return { status: "error", message: `Google's own test of this page failed (${lhr.runtimeError.code}).` };
  }
  if (isBotCheckPage(lhr.finalUrl)) return { status: "error", message: BOT_CHECK_MESSAGE };
  const score = lhr.categories?.performance?.score;
  if (score === null || score === undefined) {
    return { status: "error", message: "PageSpeed Insights couldn't score this page." };
  }
  const metrics: PsiLab["metrics"] = {};
  for (const [key, id] of Object.entries(LAB_AUDITS) as [MetricKey, string][]) {
    const value = lhr.audits[id]?.numericValue;
    if (value !== undefined) metrics[key] = value;
  }
  return {
    status: "ok",
    data: {
      score: Math.round(score * 100),
      metrics,
      cpuBenchmark: lhr.environment?.benchmarkIndex,
      lighthouseVersion: lhr.lighthouseVersion,
      fetchedAt: lhr.fetchTime,
    },
  };
}

/** Turns PSI's error into something a PerfScope user can act on (never includes the key). */
function describeError(status: number, message: string): string {
  if (/API key not valid|API_KEY_INVALID/i.test(message)) {
    return "The PageSpeed Insights API key isn't valid. Check PAGESPEED_API_KEY in perfscope/.env.";
  }
  if (status === 403) {
    return "The PageSpeed Insights API isn't enabled for this key's Google Cloud project (or the key is restricted to other APIs).";
  }
  if (status === 429) return "Today's free PageSpeed Insights quota is used up. It resets daily.";
  return `PageSpeed Insights couldn't analyze this page (${message.replace(/\.$/, "") || `HTTP ${status}`}).`;
}

export interface PageSpeedResult {
  fieldData: FieldDataResult;
  psiLab: PsiLabResult;
  /** PSI's full Lighthouse report, when its lab test succeeded — the same one pagespeed.web.dev shows */
  lhr?: LighthouseResult;
}

/**
 * Fetches how real Chrome users experienced `url` on this device, and Google's own lab score for
 * it. Never throws — any problem is reported as a status, since both are extra and must never fail
 * the analysis itself.
 */
export async function fetchPageSpeed(url: string, strategy: Strategy, signal?: AbortSignal): Promise<PageSpeedResult> {
  const result = await fetchPageSpeedOnce(url, strategy, signal);
  // Google now and then shows PSI's own test a robot check (google.com/sorry/) instead of the page;
  // it rarely happens twice in a row, so one more try usually measures the real page.
  if (result.psiLab.status === "error" && result.psiLab.message === BOT_CHECK_MESSAGE && !signal?.aborted) {
    return fetchPageSpeedOnce(url, strategy, signal);
  }
  return result;
}

const BOT_CHECK_MESSAGE = "Google's own test was shown a robot check (CAPTCHA) instead of the page.";

async function fetchPageSpeedOnce(url: string, strategy: Strategy, signal?: AbortSignal): Promise<PageSpeedResult> {
  const key = process.env.PAGESPEED_API_KEY?.trim();
  if (!key) return { fieldData: { status: "no-key" }, psiLab: { status: "no-key" } };
  const failed = (message: string): PageSpeedResult => ({
    fieldData: { status: "error", message },
    psiLab: { status: "error", message },
  });

  const params = new URLSearchParams({ url, strategy, category: "performance", key });
  // Adds the errors-in-console audit, for the report's console errors. Lighthouse loads the page
  // once for all categories, so this doesn't change the performance score or any metric.
  params.append("category", "best-practices");
  const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])];
  let res: Response;
  let body: PsiResponse;
  try {
    res = await fetch(`${API_URL}?${params}`, { signal: AbortSignal.any(signals) });
    body = (await res.json()) as PsiResponse;
  } catch (err) {
    if (signal?.aborted) return failed("Cancelled.");
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return failed(timedOut ? "PageSpeed Insights took too long to respond." : "Couldn't reach PageSpeed Insights.");
  }

  if (!res.ok || body.error) {
    return failed(describeError(body.error?.code ?? res.status, body.error?.message ?? ""));
  }
  const psiLab = mapLab(body.lighthouseResult);
  return { fieldData: mapField(body), psiLab, lhr: psiLab.status === "ok" ? body.lighthouseResult : undefined };
}

function mapField(body: PsiResponse): FieldDataResult {
  // Page-level data when this exact URL has enough traffic; otherwise PSI falls back to the whole
  // site (origin), which it flags with origin_fallback.
  const page = body.loadingExperience;
  const pageMetrics = page?.origin_fallback ? null : mapExperience(page);
  if (pageMetrics) return { status: "ok", data: { scope: "url", metrics: pageMetrics } };
  const originMetrics = mapExperience(body.originLoadingExperience) ?? mapExperience(page);
  if (originMetrics) return { status: "ok", data: { scope: "origin", metrics: originMetrics } };
  return { status: "none" };
}
