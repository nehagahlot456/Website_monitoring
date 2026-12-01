import { median, runConditions } from "./conditions.ts";
import { mapFindings, type FindingAudit } from "./findings.ts";
import type {
  ConsoleError,
  Impact,
  Issue,
  MetricKey,
  NetworkRequest,
  PerformanceResult,
  Recommendation,
  Resource,
  ResourceTypeSummary,
  Severity,
  Strategy,
} from "../src/types/performance.ts";

// Minimal shape of the Lighthouse result (LH.Result) fields we read.
interface LhAudit {
  id: string;
  title: string;
  description: string;
  score: number | null;
  scoreDisplayMode?: string;
  displayValue?: string;
  numericValue?: number;
  details?: {
    type?: string;
    overallSavingsMs?: number;
    items?: Array<Record<string, unknown>>;
  };
}

export interface LighthouseResult {
  finalUrl?: string;
  fetchTime?: string;
  lighthouseVersion?: string;
  environment?: { benchmarkIndex?: number; hostUserAgent?: string };
  runWarnings?: string[];
  runtimeError?: { code: string; message: string };
  /** Who owns each domain the page used: the site itself, a known company, or an unknown domain */
  entities?: Array<{ name: string; category?: string; isFirstParty?: boolean; isUnrecognized?: boolean }>;
  categories: { performance: { score: number | null; auditRefs?: Array<{ id: string }> } };
  audits: Record<string, LhAudit>;
}

/** Strips Lighthouse's markdown links: "[Learn more](https://...)" → "Learn more". */
function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`/g, "")
    .replace(/\s*Learn (more|how)[^.]*\.?$/i, "")
    .trim();
}

function fileName(url: string): string {
  try {
    const { pathname, hostname } = new URL(url);
    const last = pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : hostname;
  } catch {
    return url;
  }
}

function severityFor(score: number): Severity {
  if (score < 0.5) return "high";
  if (score < 0.9) return "medium";
  return "low";
}

function impactFor(savingsMs: number): Impact {
  if (savingsMs >= 1000) return "High";
  if (savingsMs >= 300) return "Medium";
  return "Low";
}

function mapResources(audit: LhAudit | undefined): Resource[] {
  const items = audit?.details?.items ?? [];
  return items
    .map((item) => ({
      name: fileName(String(item.url ?? "")),
      type: String(item.resourceType ?? "Other"),
      size: Number(item.transferSize ?? 0) / 1024,
      duration: Math.max(0, Number(item.endTime ?? 0) - Number(item.startTime ?? 0)),
    }))
    .filter((r) => r.size > 0)
    .sort((a, b) => b.size - a.size)
    .slice(0, 8);
}

// Ad and tracking URLs can be thousands of characters long; nobody needs more than this to tell
// which request it was, and keeping the whole thing would bloat every saved report.
const MAX_URL_LENGTH = 300;

/**
 * Every request the page made, in the order they started, for the network waterfall. Who owns each
 * one comes from Lighthouse's entity list: the site itself, a company it recognizes (from the
 * third-party-web database), or a domain it doesn't know, which is labelled as just that.
 */
function mapNetwork(audit: LhAudit | undefined, entities: LighthouseResult["entities"] = []): NetworkRequest[] {
  const items = audit?.details?.items ?? [];
  const byName = new Map(entities.map((e) => [e.name, e]));
  // Older Lighthouse versions don't mark the first party; the page itself (the first request) is.
  const firstParty = entities.find((e) => e.isFirstParty)?.name ?? items[0]?.entity;
  return items
    .map((item) => {
      const url = String(item.url ?? "");
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        /* data: URLs and the like have no host */
      }
      const start = Number(item.networkRequestTime ?? item.rendererStartTime ?? 0);
      const status = Number(item.statusCode ?? 0);
      return {
        url: url.length > MAX_URL_LENGTH ? `${url.slice(0, MAX_URL_LENGTH)}…` : url,
        name: fileName(url).slice(0, 120),
        host,
        type: String(item.resourceType ?? "Other"),
        // Lighthouse writes -1 for a request that got no response at all.
        status: status > 0 ? status : 0,
        start,
        end: Math.max(start, Number(item.networkEndTime ?? start)),
        size: Number(item.transferSize ?? 0) / 1024,
        ...(item.entity !== undefined && { site: String(item.entity) }),
        thirdParty: firstParty !== undefined && item.entity !== undefined && item.entity !== firstParty,
        ...owner(byName.get(String(item.entity)), firstParty),
      };
    })
    .sort((a, b) => a.start - b.start);
}

/** The company behind a request, only when Lighthouse actually recognizes it. */
function owner(entity: NonNullable<LighthouseResult["entities"]>[number] | undefined, firstParty: unknown) {
  if (!entity || entity.isUnrecognized || entity.name === firstParty) return {};
  return { company: entity.name, ...(entity.category && { category: entity.category }) };
}

/** The errors-in-console audit's items (only present when the best-practices audits ran). */
function mapConsoleErrors(audit: LhAudit | undefined): ConsoleError[] | undefined {
  if (!audit) return undefined;
  return (audit.details?.items ?? []).map((item) => {
    const location = item.sourceLocation as { url?: string } | undefined;
    const url = String(location?.url ?? item.url ?? "");
    return {
      source: String(item.source ?? "other"),
      message: String(item.description ?? "").slice(0, 500),
      url: url ? url.slice(0, MAX_URL_LENGTH) : undefined,
    };
  });
}

/** Page weight per resource type, from the resource-summary audit (the whole page, not just the top items). */
function mapPageWeight(audit: LhAudit | undefined): ResourceTypeSummary[] {
  return (audit?.details?.items ?? [])
    .filter((item) => item.resourceType !== "total" && item.resourceType !== "third-party")
    .map((item) => ({
      type: String(item.resourceType),
      label: String(item.label ?? item.resourceType),
      requests: Number(item.requestCount ?? 0),
      size: Number(item.transferSize ?? 0) / 1024,
    }))
    .filter((t) => t.requests > 0)
    .sort((a, b) => b.size - a.size);
}

// These audits are already surfaced as their own metric cards, so they're
// excluded from the generic issues/recommendations lists below.
const METRIC_AUDIT_IDS = new Set([
  "largest-contentful-paint",
  "first-contentful-paint",
  "speed-index",
  "total-blocking-time",
  "cumulative-layout-shift",
  "interactive",
  "max-potential-fid",
  "server-response-time",
]);

// The Lighthouse audit behind each lab metric.
const METRIC_AUDITS: Partial<Record<MetricKey, string>> = {
  lcp: "largest-contentful-paint",
  cls: "cumulative-layout-shift",
  fcp: "first-contentful-paint",
  ttfb: "server-response-time",
  speedIndex: "speed-index",
  tbt: "total-blocking-time",
  tti: "interactive",
};

/** Each metric's [lowest, highest] value across all runs, for showing how much it varied. */
function metricRanges(runs: LighthouseResult[]): PerformanceResult["metricRanges"] {
  const ranges: NonNullable<PerformanceResult["metricRanges"]> = {};
  for (const [key, id] of Object.entries(METRIC_AUDITS) as [MetricKey, string][]) {
    const values = runs.map((run) => run.audits[id]?.numericValue).filter((v): v is number => v !== undefined);
    if (values.length > 0) ranges[key] = [Math.min(...values), Math.max(...values)];
  }
  return ranges;
}

/**
 * Maps the reported (median) run to PerfScope's result. `runs` is every run it was picked
 * from, so each metric's spread across them can be shown next to the reported value.
 */
export function mapLighthouseResult(
  lhr: LighthouseResult,
  strategy: Strategy,
  runs: LighthouseResult[] = [lhr],
  discarded = 0,
): PerformanceResult {
  const { audits, categories } = lhr;
  const num = (id: string) => audits[id]?.numericValue ?? 0;

  const failing = Object.values(audits).filter(
    (a) =>
      a.score !== null &&
      a.score < 0.9 &&
      (a.scoreDisplayMode === "numeric" || a.scoreDisplayMode === "binary") &&
      a.details?.type !== undefined &&
      !METRIC_AUDIT_IDS.has(a.id),
  );

  const issues: Issue[] = failing
    .sort((a, b) => (a.score ?? 1) - (b.score ?? 1))
    .slice(0, 6)
    .map((a) => ({
      title: a.title,
      description: stripMarkdown(a.description),
      severity: severityFor(a.score ?? 1),
      impact: a.displayValue || "Review recommended",
    }));

  const recommendations: Recommendation[] = failing
    .filter((a) => (a.details?.overallSavingsMs ?? 0) > 0)
    .sort((a, b) => (b.details?.overallSavingsMs ?? 0) - (a.details?.overallSavingsMs ?? 0))
    .slice(0, 4)
    .map((a) => ({
      title: a.title,
      description: stripMarkdown(a.description),
      impact: impactFor(a.details?.overallSavingsMs ?? 0),
    }));

  return {
    url: lhr.finalUrl ?? "",
    score: Math.round((categories.performance.score ?? 0) * 100),
    metrics: {
      lcp: num("largest-contentful-paint"),
      // INP needs real-user field data, which a single lab run doesn't have.
      inp: null,
      cls: num("cumulative-layout-shift"),
      fcp: num("first-contentful-paint"),
      // Missing now and then from Google's report; "not measured" is the truth, 0 ms would not be.
      ttfb: audits["server-response-time"]?.numericValue ?? null,
      speedIndex: num("speed-index"),
      tbt: num("total-blocking-time"),
      tti: num("interactive"),
    },
    resources: mapResources(audits["network-requests"]),
    pageWeight: mapPageWeight(audits["resource-summary"]),
    // Only the performance category's audits: the report also asks for best-practices (for the
    // console errors), whose cookie and deprecation checks aren't about speed.
    findings: mapFindings(audits as Record<string, FindingAudit>, categories.performance.auditRefs?.map((ref) => ref.id)),
    network: mapNetwork(audits["network-requests"], lhr.entities),
    consoleErrors: mapConsoleErrors(audits["errors-in-console"]),
    metricRanges: metricRanges(runs),
    runCount: runs.length,
    conditions: {
      cpuBenchmark: Math.round(median(runs.map((r) => runConditions(r).cpu))),
      rttMs: Math.round(runConditions(lhr).rttMs),
      serverLatencyMs: Math.round(runConditions(lhr).serverLatencyMs),
      lighthouseVersion: lhr.lighthouseVersion,
      chromeVersion: /Chrome\/([\d.]+)/.exec(lhr.environment?.hostUserAgent ?? "")?.[1],
      discardedRuns: discarded,
    },
    // Lighthouse's own notes about this run (redirects, a slow CPU, ...), minus markdown links.
    warnings: [...new Set(lhr.runWarnings ?? [])].map(stripMarkdown),
    issues,
    recommendations,
    strategy,
    fetchedAt: lhr.fetchTime ?? new Date().toISOString(),
  };
}
