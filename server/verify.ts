// Proves that a PerfScope report shows exactly what Google PageSpeed Insights shows:
//
//   npm run verify                          (a built-in mix of sites, mobile and desktop)
//   npm run verify -- https://example.com   (your own list)
//
// For each site and device it asks PSI for its Lighthouse report, puts it through the same code
// the /api/analyze route uses (mapLighthouseResult, formatMetric, rateMetric), and compares every
// value the user sees with Google's own: the score, each metric's text ("1.2 s", "1,190 ms",
// "0.04") and its colour (good / needs improvement / poor). Any difference is printed and the
// command exits with code 1. Needs PAGESPEED_API_KEY in .env.
import { formatMetric, rateMetric } from "../src/lib/metrics.ts";
import { normalizeUrl } from "../src/lib/normalizeUrl.ts";
import type { MetricKey, Strategy } from "../src/types/performance.ts";
import { mapLighthouseResult } from "./mapLighthouse.ts";
import { fetchPageSpeed } from "./pagespeed.ts";

// Fast and slow, small and huge, static and script-heavy, so every scoring range gets exercised.
const DEFAULT_SITES = [
  "https://www.wikipedia.org/",
  "https://www.google.com/",
  "https://www.amazon.in/",
  "https://www.bbc.com/",
  "https://www.netflix.com/",
  "https://www.flipkart.com/",
  "https://www.cnn.com/",
  "https://web.dev/",
  "https://example.com/",
  "https://www.youtube.com/",
];

// Each metric PerfScope shows, and the Lighthouse audit it comes from.
const AUDITS: [MetricKey, string][] = [
  ["fcp", "first-contentful-paint"],
  ["lcp", "largest-contentful-paint"],
  ["tbt", "total-blocking-time"],
  ["cls", "cumulative-layout-shift"],
  ["speedIndex", "speed-index"],
  ["tti", "interactive"],
];

// PSI allows a few tests at once; more than that and they start timing out.
const AT_ONCE = 4;

interface Audit {
  score: number | null;
  displayValue?: string;
  numericValue?: number;
}

const args = process.argv.slice(2);
const urls = args.length > 0 ? args.map((a) => normalizeUrl(a) ?? a) : DEFAULT_SITES;
if (!process.env.PAGESPEED_API_KEY) {
  console.error("PAGESPEED_API_KEY is missing from .env, so there is no Google result to compare with.");
  process.exit(1);
}

const rating = (score: number | null) => (score === null ? null : score >= 0.9 ? "good" : score >= 0.5 ? "warning" : "poor");

let checked = 0;
let identical = 0;
let skipped = 0;
const mismatches: string[] = [];

async function verify(url: string, strategy: Strategy) {
  const label = `${url.replace(/^https?:\/\//, "").slice(0, 30).padEnd(30)} ${strategy.padEnd(7)}`;
  const psi = await fetchPageSpeed(url, strategy);
  if (!psi.lhr) {
    skipped++;
    console.log(`${label} skipped (${psi.psiLab.status === "error" ? psi.psiLab.message : psi.psiLab.status})`);
    return;
  }
  const report = mapLighthouseResult(psi.lhr, strategy);
  const audits = (psi.lhr as unknown as { audits: Record<string, Audit> }).audits;
  const problems: string[] = [];
  const compare = (what: string, ours: unknown, google: unknown) => {
    checked++;
    if (ours === google) identical++;
    else problems.push(`${what}: PerfScope ${String(ours)}, Google ${String(google)}`);
  };

  compare("score", report.score, Math.round((psi.lhr.categories.performance.score ?? 0) * 100));
  for (const [key, id] of AUDITS) {
    const audit = audits[id];
    // Lighthouse puts a non-breaking space between the number and the unit.
    compare(`${key} value`, formatMetric(key, report.metrics[key]), audit.displayValue?.replace(/ /g, " "));
    compare(`${key} colour`, rateMetric(key, report.metrics[key], strategy), rating(audit.score));
  }
  compare("ttfb", report.metrics.ttfb, audits["server-response-time"]?.numericValue ?? null);

  const inp = psi.fieldData.status === "ok" ? psi.fieldData.data.metrics.inp?.p75 : undefined;
  const field = inp === undefined ? "no real-user INP" : `real-user INP ${inp} ms`;
  console.log(`${label} score ${String(report.score).padStart(3)}  ${problems.length ? "DIFFERENT" : "identical"}  (${field})`);
  for (const p of problems) mismatches.push(`${label} ${p}`);
}

const jobs = urls.flatMap((url) => (["mobile", "desktop"] as const).map((strategy) => () => verify(url, strategy)));
console.log(`Comparing ${jobs.length} PerfScope reports with Google PageSpeed Insights...\n`);
for (let i = 0; i < jobs.length; i += AT_ONCE) {
  await Promise.all(jobs.slice(i, i + AT_ONCE).map((job) => job()));
}

console.log(`\n${identical}/${checked} values identical to Google's.`);
if (skipped > 0) console.log(`${skipped} test(s) skipped because Google couldn't test the page; run again later.`);
if (mismatches.length > 0) {
  console.log("\nDifferences:");
  for (const m of mismatches) console.log(`  ${m}`);
  process.exit(1);
}
