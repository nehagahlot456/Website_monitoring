export type Severity = "high" | "medium" | "low";

export type Impact = "High" | "Medium" | "Low";

export type Strategy = "mobile" | "desktop";

export type Rating = "good" | "warning" | "poor";

export interface Metrics {
  /** Largest Contentful Paint (ms) */
  lcp: number;
  /** Interaction to Next Paint (ms) — field data only, null when unavailable */
  inp: number | null;
  /** Cumulative Layout Shift (unitless) */
  cls: number;
  /** First Contentful Paint (ms) */
  fcp: number;
  /** Time to First Byte (ms) — null when the test didn't report it */
  ttfb: number | null;
  /** Speed Index (ms) */
  speedIndex: number;
  /** Total Blocking Time (ms) */
  tbt: number;
  /** Time to Interactive (ms) — absent on reports saved before it was collected */
  tti?: number;
}

export type MetricKey = keyof Metrics;

/** Page weight for one resource type, from Lighthouse's resource summary. */
export interface ResourceTypeSummary {
  type: string;
  label: string;
  requests: number;
  /** Transfer size (KB) */
  size: number;
}

export interface Resource {
  name: string;
  type: string;
  /** Transfer size (KB) */
  size: number;
  /** Download duration (ms) */
  duration: number;
}

/** One file or API call the page made while loading, for the network waterfall. */
export interface NetworkRequest {
  url: string;
  /** Short name to show: the file name, or the host for a bare address */
  name: string;
  host: string;
  /** Lighthouse's resource type: Document, Script, Stylesheet, Image, Font, Fetch, XHR, ... */
  type: string;
  /** HTTP status code; 0 when the request never got a response (blocked, network error) */
  status: number;
  /** When the request started and finished, in ms from the start of the page load */
  start: number;
  end: number;
  /** Transfer size (KB) */
  size: number;
  /** True when it came from a domain other than the page's own (the site's own CDN can count as one) */
  thirdParty: boolean;
  /** The domain it belongs to, as Lighthouse groups them (e.g. "bbci.co.uk" for static.files.bbci.co.uk) */
  site?: string;
  /** The company behind it, when Lighthouse recognizes it (e.g. "Google Analytics") */
  company?: string;
  /** What that company's service is, e.g. "analytics", "ad", "cdn" */
  category?: string;
}

/** An error the page wrote to the browser console while loading. */
export interface ConsoleError {
  /** Where it came from: "javascript" (an uncaught error), "network" (a failed load), "console.error", ... */
  source: string;
  message: string;
  /** The script or file it came from, when known */
  url?: string;
}

/** One piece of proof behind a finding: a file or page element, with what the test measured for it. */
export interface Evidence {
  /** The file name or URL, the page element, or the check that failed */
  label: string;
  /** What the label is: a downloaded file, an element on the page, a failed check, or something else */
  kind: "file" | "element" | "check" | "other";
  url?: string;
  /** Measured values, e.g. [{ label: "Transfer Size", text: "187 KB" }] */
  values: { label: string; text: string }[];
}

/** A problem the test found, in plain words, with the evidence from this test that proves it. */
export interface Finding {
  /** The Lighthouse audit it comes from */
  id: string;
  title: string;
  /** What's wrong, in plain words */
  problem: string;
  /** How to fix it, when there's a standard fix */
  fix?: string;
  /** The audit's own title in Lighthouse / PageSpeed Insights, so it can be looked up there */
  lighthouseTitle: string;
  impact: Impact;
  /** Metrics Lighthouse says fixing this would improve: "LCP", "FCP", "TBT", "CLS", "INP" */
  affects: string[];
  /** Lighthouse's estimate of the time fixing this could save on the most affected metric (ms) */
  savingsMs?: number;
  /** Lighthouse's estimate of the CLS fixing this could save */
  savingsCls?: number;
  /** Lighthouse's one-line result, e.g. "Est savings of 839 KiB" */
  summary?: string;
  /** The first few items of proof, most important first */
  evidence: Evidence[];
  /** How many items of proof Lighthouse listed in total */
  evidenceTotal: number;
}

export interface Issue {
  title: string;
  description: string;
  severity: Severity;
  impact: string;
}

export interface Recommendation {
  title: string;
  description: string;
  impact: Impact;
}

export interface PerformanceResult {
  /** Database id of the saved analysis — absent for sample data */
  id?: number;
  url: string;
  score: number;
  metrics: Metrics;
  resources: Resource[];
  issues: Issue[];
  recommendations: Recommendation[];
  /** Page weight by resource type — absent on reports saved before it was collected */
  pageWeight?: ResourceTypeSummary[];
  /** The page's problems with their evidence, most serious first — absent on older reports */
  findings?: Finding[];
  /** Every request the page made while loading, in start order — absent on older reports */
  network?: NetworkRequest[];
  /** Errors in the browser console while loading — absent on older reports, which didn't collect them */
  consoleErrors?: ConsoleError[];
  strategy?: Strategy;
  fetchedAt?: string;
  /**
   * Each lab metric's lowest and highest value across the Lighthouse runs the reported (median)
   * run was picked from — absent on reports saved before multi-run analysis
   */
  metricRanges?: Partial<Record<MetricKey, [number, number]>>;
  /** How many Lighthouse runs the report's median run was picked from */
  runCount?: number;
  /** The machine and network conditions the test ran under — absent on older reports */
  conditions?: TestConditions;
  /** Anything that may have made this measurement unrepresentative, in plain words */
  warnings?: string[];
  /** Real-user data from the Chrome UX Report — absent on reports saved before it was collected */
  fieldData?: FieldDataResult;
  /** Google PageSpeed Insights' own lab score for the page — absent on reports saved before it was collected */
  psiLab?: PsiLabResult;
  /**
   * Who ran the test the report is built from: "pagespeed" = Google PageSpeed Insights' own run
   * (matches pagespeed.web.dev), "local" = Lighthouse on this computer. Absent on older reports (local).
   */
  source?: "pagespeed" | "local";
  /** True when the result is sample data rather than a live measurement */
  isDemo?: boolean;
}

/** The conditions a report was measured under, so an unusual result can be explained. */
export interface TestConditions {
  /** Lighthouse's CPU benchmark (benchmarkIndex), median of the runs used: higher is faster */
  cpuBenchmark: number;
  /** Largest network round-trip time observed during the reported run (ms) */
  rttMs: number;
  /** Largest server response latency observed during the reported run (ms) */
  serverLatencyMs: number;
  lighthouseVersion?: string;
  /** Version of the Chrome that ran the test, e.g. "154.0.8037.58" */
  chromeVersion?: string;
  /** Runs left out because the machine or network was degraded while they ran */
  discardedRuns: number;
}

/** The Core Web Vitals (and related metrics) measured on real Chrome users. */
export type FieldMetricKey = "lcp" | "inp" | "cls" | "fcp" | "ttfb";

/** One real-user metric from the Chrome UX Report. */
export interface FieldMetric {
  /** 75th percentile across real visits — the value Google rates (ms, or unitless for CLS) */
  p75: number;
  /** Google's own rating of the p75 value */
  rating: Rating;
  /** Share of visits that were good / needs improvement / poor (fractions of 1) */
  distribution: [number, number, number];
}

/** How real Chrome users experienced the page over the last 28 days (Chrome UX Report). */
export interface FieldData {
  /** "url" when this exact page has enough traffic; otherwise "origin" (the whole site) */
  scope: "url" | "origin";
  metrics: Partial<Record<FieldMetricKey, FieldMetric>>;
}

export type FieldDataResult =
  | { status: "ok"; data: FieldData }
  /** Google has no real-user data for this page or site (not enough traffic) */
  | { status: "none" }
  /** PAGESPEED_API_KEY isn't set, so real-user data wasn't requested */
  | { status: "no-key" }
  | { status: "error"; message: string };

/** PageSpeed Insights' own lab audit: one Lighthouse run on Google's servers. */
export interface PsiLab {
  /** 0–100, the score shown on pagespeed.web.dev */
  score: number;
  metrics: Partial<Record<MetricKey, number>>;
  /** Google's test machine's CPU benchmark (benchmarkIndex): higher is faster */
  cpuBenchmark?: number;
  lighthouseVersion?: string;
  fetchedAt?: string;
}

export type PsiLabResult =
  | { status: "ok"; data: PsiLab }
  | { status: "no-key" }
  | { status: "error"; message: string };

/** One saved scan, as used for trend lines. */
export interface ScanPoint {
  id: number;
  createdAt: string;
  strategy: Strategy;
  score: number;
  metrics: Metrics;
}

/** Other saved scans of the same URL, for comparing a report against its history. */
export interface ReportContext {
  /** Scans of the same URL and device up to and including this report, oldest first */
  history: ScanPoint[];
  /** The most recent scan of this URL for each device */
  latestByStrategy: Partial<Record<Strategy, ScanPoint>>;
}
