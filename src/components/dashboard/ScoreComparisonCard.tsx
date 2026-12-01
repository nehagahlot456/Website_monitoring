import type { ReactNode } from "react";
import { CircleAlert, ExternalLink, KeyRound, Scale } from "lucide-react";
import { AGREEMENT_LABEL, agreement, compareMetrics, gapReasons, type Agreement } from "../../lib/scoreComparison";
import { METRIC_INFO, formatMetric, rateMetric, rateScore } from "../../lib/metrics";
import type { PerformanceResult, PsiLabResult, Rating, Strategy } from "../../types/performance";

interface Props {
  result: PerformanceResult;
  psiLab: PsiLabResult;
  strategy: Strategy;
}

const AGREEMENT_RATING: Record<Agreement, Rating> = { match: "good", close: "warning", differs: "poor" };

function Notice({ icon: Icon, children }: { icon: typeof Scale; children: ReactNode }) {
  return (
    <div className="field-notice">
      <Icon size={18} />
      <p>{children}</p>
    </div>
  );
}

function ScoreBox({ label, score, note }: { label: string; score: number; note: string }) {
  return (
    <div className="stat-tile compare-score">
      <span>{label}</span>
      <strong className={rateScore(score)}>{score}</strong>
      <span className="field-share">{note}</span>
    </div>
  );
}

/** PerfScope's score next to Google PageSpeed Insights' score for the same page, and why they differ. */
export default function ScoreComparisonCard({ result, psiLab, strategy }: Props) {
  const psiLink = `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(result.url)}&form_factor=${strategy}`;

  return (
    <section className="card field-card compare-card" id="score-check">
      <div className="card-header">
        <div className="card-title">
          <h3>Score check against Google</h3>
          {psiLab.status === "ok" && (
            <span className={`pill ${AGREEMENT_RATING[agreement(result.score, psiLab.data.score)]}`}>
              <span className="dot" />
              {AGREEMENT_LABEL[agreement(result.score, psiLab.data.score)]}
            </span>
          )}
        </div>
        <a className="muted-note compare-link" href={psiLink} target="_blank" rel="noreferrer">
          Open in PageSpeed Insights <ExternalLink size={12} />
        </a>
      </div>

      {psiLab.status === "no-key" && (
        <Notice icon={KeyRound}>
          Add a free PageSpeed Insights API key to check this score against Google's own test of the same page. Put{" "}
          <code>PAGESPEED_API_KEY=your-key</code> in <code>perfscope/.env</code> and restart PerfScope.
        </Notice>
      )}
      {psiLab.status === "error" && <Notice icon={CircleAlert}>Couldn't get Google's score: {psiLab.message}</Notice>}

      {psiLab.status === "ok" && (
        <>
          <div className="compare-body">
            <div className="stat-tiles three">
              <ScoreBox
                label="PerfScope"
                score={result.score}
                note={`Median of ${result.runCount ?? 1} runs on this computer`}
              />
              <ScoreBox label="PageSpeed Insights" score={psiLab.data.score} note="1 run on Google's servers" />
              <div className="stat-tile compare-score">
                <span>Difference</span>
                <strong>
                  {result.score - psiLab.data.score > 0 ? "+" : ""}
                  {result.score - psiLab.data.score}
                </strong>
                <span className="field-share">Up to ±5 is normal between any two runs</span>
              </div>
            </div>

            <table className="compare-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>PerfScope</th>
                  <th>Google</th>
                </tr>
              </thead>
              <tbody>
                {compareMetrics(result, psiLab.data, strategy).map((m) => (
                  <tr key={m.key}>
                    <td title={METRIC_INFO[m.key].description}>{METRIC_INFO[m.key].label}</td>
                    <td className={rateMetric(m.key, m.ours, strategy) ?? ""}>{formatMetric(m.key, m.ours)}</td>
                    <td className={rateMetric(m.key, m.theirs, strategy) ?? ""}>{formatMetric(m.key, m.theirs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="compare-heading">Why the two scores can differ</h4>
          <ul className="compare-reasons">
            {gapReasons(result, psiLab.data, strategy).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p className="muted-note field-scope">
            Both scores use the same Lighthouse formula, so neither one is wrong. They're two tests of the same page on
            different machines in different places. Chrome DevTools runs Lighthouse on your own computer, like PerfScope.
            Run it in an Incognito window with other programs closed and it should land close to PerfScope's score.
          </p>
        </>
      )}
    </section>
  );
}
