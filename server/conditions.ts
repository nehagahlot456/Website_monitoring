import type { PerformanceResult, TestConditions } from "../src/types/performance.ts";
import { recentConditions } from "./db.ts";
import type { LighthouseResult } from "./mapLighthouse.ts";

/** How fast this machine's CPU and network were during one run. */
export interface RunConditions {
  /** Lighthouse's CPU benchmark (benchmarkIndex): higher is faster */
  cpu: number;
  /** Largest network round-trip time Lighthouse observed to any origin (ms) */
  rttMs: number;
  /** Largest server response latency Lighthouse observed from any origin (ms) */
  serverLatencyMs: number;
}

export function runConditions(lhr: LighthouseResult): RunConditions {
  return {
    cpu: lhr.environment?.benchmarkIndex ?? 0,
    rttMs: lhr.audits["network-rtt"]?.numericValue ?? 0,
    serverLatencyMs: lhr.audits["network-server-latency"]?.numericValue ?? 0,
  };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Which runs ran under degraded conditions compared with the others in the same analysis: the
 * CPU more than 20% slower than typical (another program competing for it), or the network or
 * server more than twice as slow (a congested connection). Lighthouse's simulated metrics are
 * computed from what it observes, so such a run's FCP/LCP/TBT come out slower than the site is.
 */
export function degradedRuns(runs: LighthouseResult[]): Set<LighthouseResult> {
  const conditions = runs.map(runConditions);
  const cpu = median(conditions.map((c) => c.cpu));
  const rtt = median(conditions.map((c) => c.rttMs));
  const latency = median(conditions.map((c) => c.serverLatencyMs));
  return new Set(
    runs.filter((_, i) => {
      const c = conditions[i];
      return (
        (cpu > 0 && c.cpu < cpu * 0.8) ||
        (c.rttMs > rtt * 2 && c.rttMs > rtt + 100) ||
        (c.serverLatencyMs > latency * 2 && c.serverLatencyMs > latency + 200)
      );
    }),
  );
}

// How many earlier analyses a baseline needs before it's trusted, and how many it looks back over.
const MIN_BASELINE = 3;
const BASELINE_SIZE = 20;

/**
 * Plain-words warnings when this whole analysis ran under worse conditions than usual — which
 * run-by-run filtering can't catch, since every run was affected alike. Compares the CPU with
 * this machine's recent analyses, and the network/server with the user's earlier tests of the
 * same page. Must be called before the analysis itself is saved.
 */
export function conditionWarnings(result: PerformanceResult, userId: number): string[] {
  const now = result.conditions;
  if (!now) return [];
  const warnings: string[] = [];

  const machine = recentConditions(BASELINE_SIZE);
  if (machine.length >= MIN_BASELINE) {
    const usual = median(machine.map((c) => c.cpuBenchmark));
    if (now.cpuBenchmark < usual * 0.75) {
      warnings.push(
        `This computer's CPU was about ${Math.round((1 - now.cpuBenchmark / usual) * 100)}% slower than usual during ` +
          "this test (another program was probably busy), so FCP, LCP and TBT may be higher than normal. " +
          "Re-run it when the computer is idle.",
      );
    }
  }

  const site = recentConditions(BASELINE_SIZE, { userId, url: result.url, strategy: result.strategy ?? "mobile" });
  if (site.length >= MIN_BASELINE) {
    const usualLatency = median(site.map((c: TestConditions) => c.serverLatencyMs));
    const usualRtt = median(site.map((c: TestConditions) => c.rttMs));
    if (now.serverLatencyMs > usualLatency * 2 && now.serverLatencyMs > usualLatency + 200) {
      warnings.push(
        `The website responded much more slowly than in your earlier tests of it (${now.serverLatencyMs} ms vs ` +
          `usually ${Math.round(usualLatency)} ms), so load times may be higher than normal. Re-run to check.`,
      );
    } else if (now.rttMs > usualRtt * 2 && now.rttMs > usualRtt + 100) {
      warnings.push(
        `Your network connection was much slower than in earlier tests of this page (${now.rttMs} ms round trips vs ` +
          `usually ${Math.round(usualRtt)} ms), so load times may be higher than normal. Re-run to check.`,
      );
    }
  }
  return warnings;
}
