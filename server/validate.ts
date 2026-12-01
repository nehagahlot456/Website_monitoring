// Checks PerfScope's scores against Google PageSpeed Insights over a list of sites:
//
//   npm run validate -- https://example.com https://web.dev
//   npm run validate -- --desktop https://example.com
//
// For each site it prints PerfScope's reported (median) score, the spread of its individual runs,
// and PSI's score for the same page, then a summary of how often the two agree. Needs
// PAGESPEED_API_KEY in .env for the PSI column; without it, only repeatability is checked.
import { normalizeUrl } from "../src/lib/normalizeUrl.ts";
import type { Strategy } from "../src/types/performance.ts";
import { runLighthouse } from "./lighthouse.ts";
import { fetchPageSpeed } from "./pagespeed.ts";

const args = process.argv.slice(2);
const strategy: Strategy = args.includes("--desktop") ? "desktop" : "mobile";
const urls = args.filter((a) => !a.startsWith("--")).map((a) => normalizeUrl(a) ?? a);
if (urls.length === 0) {
  console.error("Usage: npm run validate -- [--desktop] <url> [<url> ...]");
  process.exit(1);
}

// Same bands as the report's comparison card (src/lib/scoreComparison.ts): one Lighthouse run
// commonly moves by about 5 points.
function agreement(ours: number, theirs: number): "match" | "close" | "differs" {
  const gap = Math.abs(ours - theirs);
  return gap <= 5 ? "match" : gap <= 10 ? "close" : "differs";
}

const toScore = (s: number | null | undefined) => Math.round((s ?? 0) * 100);
const counts = { match: 0, close: 0, differs: 0 };

console.log(`Checking ${urls.length} site(s) on ${strategy}...\n`);
console.log(["URL".padEnd(40), "PerfScope", "Runs".padEnd(9), "Google", "Gap", "Verdict"].join("  "));

for (const url of urls) {
  try {
    const [local, psi] = await Promise.all([runLighthouse(url, strategy), fetchPageSpeed(url, strategy)]);
    const ours = toScore(local.median.categories.performance.score);
    const runScores = local.runs.map((r) => toScore(r.categories.performance.score));
    const spread = `${Math.min(...runScores)}–${Math.max(...runScores)}`;
    let google = "—";
    let gap = "";
    let verdict = psi.psiLab.status === "error" ? psi.psiLab.message : "no API key";
    if (psi.psiLab.status === "ok") {
      const theirs = psi.psiLab.data.score;
      const a = agreement(ours, theirs);
      counts[a]++;
      google = String(theirs);
      gap = `${ours - theirs > 0 ? "+" : ""}${ours - theirs}`;
      verdict = a;
    }
    console.log([url.slice(0, 40).padEnd(40), String(ours).padEnd(9), spread.padEnd(9), google.padEnd(6), gap.padEnd(3), verdict].join("  "));
  } catch (err) {
    console.log(`${url.slice(0, 40).padEnd(40)}  failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const compared = counts.match + counts.close + counts.differs;
if (compared > 0) {
  console.log(
    `\nAgainst Google: ${counts.match} within ±5, ${counts.close} within ±10, ${counts.differs} more than 10 apart ` +
      `(of ${compared}). Gaps above 10 are explained on each report's "Score check against Google" card.`,
  );
}
