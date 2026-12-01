// Comparing PerfScope's score with Google PageSpeed Insights' score for the same page.
//
// Both come from the same Lighthouse scoring, so a gap between them is never a different formula —
// it's a different test: another machine (CPU speed), another place (network distance to the
// site's server), another Lighthouse version, or simply one noisy run. This works out which of
// those explains a particular gap, from the numbers both tests recorded.
import { METRIC_INFO, formatMetric, scorePoints } from "./metrics";
import type { MetricKey, PerformanceResult, PsiLab, Strategy } from "../types/performance";

export type Agreement = "match" | "close" | "differs";

/**
 * How closely two scores agree. Google says a single Lighthouse run of the same page commonly
 * moves by about 5 points between runs, and more on pages with lots of third-party code.
 */
export function agreement(ours: number, theirs: number): Agreement {
  const gap = Math.abs(ours - theirs);
  if (gap <= 5) return "match";
  if (gap <= 10) return "close";
  return "differs";
}

export const AGREEMENT_LABEL: Record<Agreement, string> = {
  match: "Matches Google",
  close: "Close to Google",
  differs: "Differs from Google",
};

export interface MetricComparison {
  key: MetricKey;
  ours: number | undefined;
  theirs: number | undefined;
  /** Score points this metric earned here minus on Google's test (positive: higher here) */
  pointsGap: number | null;
}

/** The weighted lab metrics side by side, with how many score points each accounts for. */
export function compareMetrics(result: PerformanceResult, psi: PsiLab, strategy: Strategy): MetricComparison[] {
  const keys: MetricKey[] = ["fcp", "lcp", "tbt", "cls", "speedIndex", "ttfb"];
  return keys.map((key) => {
    const ours = result.metrics[key] ?? undefined;
    const theirs = psi.metrics[key];
    const a = scorePoints(key, ours, strategy);
    const b = scorePoints(key, theirs, strategy);
    return { key, ours, theirs, pointsGap: a !== null && b !== null ? a - b : null };
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Plain-words reasons for the gap between the two scores, most important first. */
export function gapReasons(result: PerformanceResult, psi: PsiLab, strategy: Strategy): string[] {
  const reasons: string[] = [];
  const gap = result.score - psi.score;

  // Which metric moved the score most.
  const biggest = compareMetrics(result, psi, strategy)
    .filter((m) => m.pointsGap !== null)
    .sort((a, b) => Math.abs(b.pointsGap!) - Math.abs(a.pointsGap!))[0];
  if (biggest && Math.abs(biggest.pointsGap!) >= 3 && Math.abs(gap) > 5) {
    const { label } = METRIC_INFO[biggest.key];
    const points = Math.round(Math.abs(biggest.pointsGap!));
    reasons.push(
      `Most of the gap comes from ${label}: ${formatMetric(biggest.key, biggest.ours)} here vs ` +
        `${formatMetric(biggest.key, biggest.theirs)} on Google's test, worth ${points} score points.`,
    );
  }

  // CPU speed: Lighthouse applies the same fixed slowdown on every machine, so a faster CPU still
  // runs the page's JavaScript faster — mostly visible in TBT and LCP.
  const ourCpu = result.conditions?.cpuBenchmark;
  const theirCpu = psi.cpuBenchmark;
  if (ourCpu && theirCpu) {
    const ratio = ourCpu / theirCpu;
    if (ratio >= 1.3) {
      reasons.push(
        `This computer's CPU is about ${round1(ratio)}× as fast as Google's test machine (benchmark ` +
          `${ourCpu.toLocaleString()} vs ${Math.round(theirCpu).toLocaleString()}). Lighthouse slows both down by the ` +
          "same amount, so JavaScript runs faster here, and TBT and LCP usually score better.",
      );
    } else if (ratio <= 0.77) {
      reasons.push(
        `This computer's CPU is slower than Google's test machine (benchmark ${ourCpu.toLocaleString()} vs ` +
          `${Math.round(theirCpu).toLocaleString()}), so JavaScript-heavy metrics (TBT, LCP) come out worse here.`,
      );
    }
  }

  // Server response: Google tests from one of its own data centers, which can be much closer to
  // (or further from) the site's server than this computer is.
  const ourTtfb = result.metrics.ttfb;
  const theirTtfb = psi.metrics.ttfb;
  if (ourTtfb && theirTtfb && Math.abs(ourTtfb - theirTtfb) > 300) {
    const faster = ourTtfb < theirTtfb;
    if (Math.max(ourTtfb, theirTtfb) / Math.min(ourTtfb, theirTtfb) >= 1.5) {
      reasons.push(
        `The website's server answered ${faster ? "faster" : "slower"} for this computer ` +
          `(${formatMetric("ttfb", ourTtfb)}) than for Google (${formatMetric("ttfb", theirTtfb)}). Google tests from ` +
          `its own data centers, which are ${faster ? "further from" : "closer to"} this site's server than you are.`,
      );
    }
  }

  // Lighthouse versions: scoring curves and metric definitions change between releases.
  const ours = result.conditions?.lighthouseVersion;
  const theirs = psi.lighthouseVersion;
  if (ours && theirs && ours.split(".")[0] !== theirs.split(".")[0]) {
    reasons.push(
      `PerfScope ran Lighthouse ${ours}, Google ran Lighthouse ${theirs}. Different versions can measure and ` +
        "score some metrics differently.",
    );
  }

  reasons.push(
    `PageSpeed Insights reports a single run, which commonly moves by about 5 points if you test again. PerfScope ` +
      `reports the median of ${result.runCount ?? 1} runs, so it's the steadier of the two.`,
  );
  return reasons;
}
