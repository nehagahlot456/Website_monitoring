// Lighthouse's own scoring function (log-normal curve, 90+ boost, two-digit floor), so metric
// scores and ratings come out of the exact same math the Lighthouse report uses.
import { Util as LighthouseUtil } from "lighthouse/shared/util.js";
import type { FieldMetricKey, MetricKey, Metrics, Rating, Strategy } from "../types/performance.ts";

interface MetricInfo {
  label: string;
  short: string;
  unit: "ms" | "";
  /**
   * [good, poor] boundaries — values <= good are good, > poor are poor. Only used for metrics
   * Lighthouse doesn't score itself (INP, TTFB); the rest are rated by LIGHTHOUSE_SCORING.
   */
  thresholds: [number, number];
  description: string;
}

export const METRIC_INFO: Record<MetricKey, MetricInfo> = {
  lcp: {
    label: "Largest Contentful Paint",
    short: "LCP",
    unit: "ms",
    thresholds: [2500, 4000],
    description: "Time until the largest visible element is rendered.",
  },
  inp: {
    label: "Interaction to Next Paint",
    short: "INP",
    unit: "ms",
    thresholds: [200, 500],
    description: "Responsiveness to user input (real-user data).",
  },
  cls: {
    label: "Cumulative Layout Shift",
    short: "CLS",
    unit: "",
    thresholds: [0.1, 0.25],
    description: "How much visible content shifts unexpectedly.",
  },
  fcp: {
    label: "First Contentful Paint",
    short: "FCP",
    unit: "ms",
    thresholds: [1800, 3000],
    description: "Time until the first text or image is painted.",
  },
  ttfb: {
    label: "Time to First Byte",
    short: "TTFB",
    unit: "ms",
    thresholds: [800, 1800],
    description: "Server response time for the main document.",
  },
  speedIndex: {
    label: "Speed Index",
    short: "SI",
    unit: "ms",
    thresholds: [3400, 5800],
    description: "How quickly content is visually populated.",
  },
  tbt: {
    label: "Total Blocking Time",
    short: "TBT",
    unit: "ms",
    thresholds: [200, 600],
    description: "Main-thread time blocked by long tasks.",
  },
  tti: {
    label: "Time to Interactive",
    short: "TTI",
    unit: "ms",
    thresholds: [3800, 7300],
    description: "Time until the page is reliably ready for input.",
  },
};

export const CORE_VITALS: MetricKey[] = ["lcp", "inp", "cls"];
export const SECONDARY_METRICS: MetricKey[] = ["fcp", "ttfb", "speedIndex", "tbt"];

interface ScoringCurve {
  p10: number;
  median: number;
}

// Lighthouse 13's per-device scoring curves (each metric audit's `defaultOptions` in
// lighthouse/core/audits/metrics/*.js). Desktop is far stricter than mobile — e.g. LCP is only
// "good" up to 1.2s on desktop vs 2.5s on mobile — which is why rating against one set of
// thresholds for both devices disagreed with DevTools. Update these if Lighthouse changes them.
const LIGHTHOUSE_SCORING: Partial<Record<MetricKey, Record<Strategy, ScoringCurve>>> = {
  fcp: { mobile: { p10: 1800, median: 3000 }, desktop: { p10: 934, median: 1600 } },
  lcp: { mobile: { p10: 2500, median: 4000 }, desktop: { p10: 1200, median: 2400 } },
  speedIndex: { mobile: { p10: 3387, median: 5800 }, desktop: { p10: 1311, median: 2300 } },
  tbt: { mobile: { p10: 200, median: 600 }, desktop: { p10: 150, median: 350 } },
  cls: { mobile: { p10: 0.1, median: 0.25 }, desktop: { p10: 0.1, median: 0.25 } },
  tti: { mobile: { p10: 3785, median: 7300 }, desktop: { p10: 2468, median: 4500 } },
};

/**
 * The 0–1 score Lighthouse gives this metric value on this device, or null for metrics
 * Lighthouse doesn't score. It depends only on the value,
 * so it's the same score the audit had — including for reports saved before this existed.
 */
export function metricScore(key: MetricKey, value: number | null | undefined, strategy: Strategy): number | null {
  const curve = LIGHTHOUSE_SCORING[key]?.[strategy];
  if (!curve || value === null || value === undefined) return null;
  return LighthouseUtil.computeLogNormalScore(curve, value);
}

// How much of the 0–100 performance score each metric is worth (the performance category's
// auditRefs in lighthouse/core/config/default-config.js — the same for mobile and desktop).
export const SCORE_WEIGHTS: Partial<Record<MetricKey, number>> = {
  fcp: 10,
  speedIndex: 10,
  lcp: 25,
  tbt: 30,
  cls: 25,
};

/** How many of the 100 score points this metric value earns, or null for unweighted metrics. */
export function scorePoints(key: MetricKey, value: number | null | undefined, strategy: Strategy): number | null {
  const weight = SCORE_WEIGHTS[key];
  const score = metricScore(key, value, strategy);
  return weight === undefined || score === null ? null : weight * score;
}

/**
 * Rates a metric the way the Lighthouse report colors it: green at a score of 0.9+, orange at
 * 0.5+, red below. Matches the .status-icon.good/.warning/.poor rules in index.css.
 */
export function rateMetric(key: MetricKey, value: number | null | undefined, strategy: Strategy): Rating | null {
  if (value === null || value === undefined) return null;
  const score = metricScore(key, value, strategy);
  if (score !== null) return score >= 0.9 ? "good" : score >= 0.5 ? "warning" : "poor";
  const [good, poor] = METRIC_INFO[key].thresholds;
  if (value <= good) return "good";
  if (value <= poor) return "warning";
  return "poor";
}

// Shown in milliseconds, like Lighthouse does; every other timing metric is shown in seconds.
const MS_METRICS = new Set<MetricKey>(["tbt", "ttfb", "inp"]);

/**
 * Formats a metric exactly the way the Lighthouse report (Chrome DevTools, PageSpeed Insights)
 * does — seconds to 0.1s, milliseconds to 10ms, CLS to 0.001 (no trailing zeros) — so a value here can be compared
 * one-to-one with the same metric in a Lighthouse report.
 */
export function formatMetric(key: MetricKey, value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  // CLS to 0.001 without trailing zeros, as Lighthouse writes it: "0", "0.04", "0.116".
  if (METRIC_INFO[key].unit === "") return (Math.round(value * 1000) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
  // Grouped like the Lighthouse report ("1,190 ms"), in the viewer's locale as DevTools does.
  if (MS_METRICS.has(key)) return `${(Math.round(value / 10) * 10).toLocaleString()} ms`;
  return `${(Math.round(value / 100) / 10).toFixed(1)} s`;
}

/** Formats a real-user (CrUX) value the way PageSpeed Insights shows it ("2.1 s", "186 ms", "0.05"). */
export function formatFieldMetric(key: FieldMetricKey, value: number): string {
  if (key === "cls") return value.toFixed(2);
  if (key === "inp") return `${Math.round(value).toLocaleString()} ms`;
  return `${(Math.round(value / 100) / 10).toFixed(1)} s`;
}

/**
 * A metric's spread across runs, e.g. "0.7–1.1 s" or "650–1,530 ms" (the unit written once), or
 * null when there's no range to show.
 */
export function formatRange(key: MetricKey, range: [number, number] | undefined): string | null {
  if (!range) return null;
  const low = formatMetric(key, range[0]);
  const high = formatMetric(key, range[1]);
  if (low === high) return low;
  const unit = / \S+$/.exec(high)?.[0];
  return `${unit && low.endsWith(unit) ? low.slice(0, -unit.length) : low}–${high}`;
}

/** Tooltip explaining a metric's run range. */
export function rangeTitle(runCount: number): string {
  return (
    `Lowest–highest value across ${runCount} Lighthouse runs. The value shown is from the median ` +
    "run, the same way PageSpeed Insights recommends reporting results. A single Chrome DevTools " +
    "run can land anywhere in this range."
  );
}

export function rateScore(score: number): Rating {
  if (score >= 90) return "good";
  if (score >= 50) return "warning";
  return "poor";
}

export const RATING_LABEL: Record<Rating, string> = {
  good: "Good",
  warning: "Needs improvement",
  poor: "Poor",
};

export function formatSize(kb: number): string {
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  if (kb > 0 && kb < 1) return `${kb.toFixed(1)} KB`;
  return `${Math.round(kb)} KB`;
}

/** Score wording used on the Page Speed gauge. */
export function scoreLabel(score: number): string {
  if (score >= 90) return "Excellent";
  if (score >= 75) return "Good";
  if (score >= 50) return "Needs work";
  return "Poor";
}

/**
 * Percent change from `previous` to `current`, or null when there's nothing to compare.
 * For timing metrics lower is better, so callers treat a negative change as an improvement.
 */
export function percentChange(current: number | null | undefined, previous: number | null | undefined) {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * The three dials shown as Core Web Vitals. A single lab run can't measure INP (it needs real
 * user interactions), so when it's missing Total Blocking Time — Google's recommended lab
 * stand-in for INP — takes its place.
 */
export function vitalKeys(metrics: Metrics): MetricKey[] {
  return ["lcp", metrics.inp !== null ? "inp" : "tbt", "cls"];
}

const RATING_ORDER: Rating[] = ["good", "warning", "poor"];

/** The overall Core Web Vitals verdict: the worst rating among the three vitals. */
export function vitalsAssessment(metrics: Metrics, strategy: Strategy): Rating {
  return vitalKeys(metrics)
    .map((key) => rateMetric(key, metrics[key], strategy) ?? "good")
    .reduce((worst, r) => (RATING_ORDER.indexOf(r) > RATING_ORDER.indexOf(worst) ? r : worst), "good");
}

/** Axis label for a scan: its date, or its time of day when all scans fall on one day. */
export function scanLabeler(dates: string[]): (iso: string) => string {
  const days = new Set(dates.map((d) => new Date(d).toDateString()));
  return days.size <= 1
    ? (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
