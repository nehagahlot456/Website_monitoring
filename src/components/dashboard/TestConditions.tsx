import { Cpu, Info, TriangleAlert } from "lucide-react";
import type { PerformanceResult } from "../../types/performance";

interface Props {
  result: PerformanceResult;
}

const DEVICE: Record<string, string> = {
  mobile: "Moto G Power, slow 4G, 4× CPU slowdown (simulated)",
  desktop: "Desktop, fast connection (simulated)",
};

const PSI_TIP =
  "This report is Google PageSpeed Insights' own test, run on Google's servers: the same result as " +
  "pagespeed.web.dev. Lighthouse in Chrome DevTools runs on your own computer, network and browser, so its " +
  "numbers will differ. Every lab run also varies a little, even on PageSpeed Insights itself.";

const COMPARE_TIP =
  "To compare with Chrome DevTools fairly: use an Incognito window, pick the same device, close other " +
  "heavy programs, and don't run both tests at the same time. Even then, single runs differ from each " +
  "other, which is why PerfScope reports the median of several clean runs.";

/** What the report was measured under, and anything that may have skewed it. */
export default function TestConditions({ result }: Props) {
  const c = result.conditions;
  const warnings = result.warnings ?? [];
  if (!c && warnings.length === 0) return null;

  return (
    <>
      {warnings.length > 0 && (
        <div className="conditions-warning" role="status">
          <TriangleAlert size={16} />
          <div>
            <strong>This result may not be representative</strong>
            <ul>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {c && (
        <p className="conditions-line">
          <Cpu size={13} />
          <span>
            {[
              c.lighthouseVersion && `Lighthouse ${c.lighthouseVersion}`,
              c.chromeVersion && `Chrome ${c.chromeVersion.split(".")[0]}`,
              DEVICE[result.strategy ?? "mobile"],
              `CPU benchmark ${c.cpuBenchmark.toLocaleString()}`,
              result.source === "pagespeed"
                ? "tested by Google PageSpeed Insights"
                : `median of ${result.runCount ?? 1} runs on this computer` +
                  (c.discardedRuns > 0 ? ` (${c.discardedRuns} discarded: slow machine or network)` : ""),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span
            className="conditions-tip"
            title={result.source === "pagespeed" ? PSI_TIP : COMPARE_TIP}
            tabIndex={0}
            aria-label={result.source === "pagespeed" ? PSI_TIP : COMPARE_TIP}
          >
            <Info size={13} /> Comparing with Chrome?
          </span>
        </p>
      )}
    </>
  );
}
