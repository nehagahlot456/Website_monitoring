import type { ReactNode } from "react";
import { CircleAlert, KeyRound, Users } from "lucide-react";
import { RATING_COLORS } from "../../lib/colors";
import { METRIC_INFO } from "../../lib/metrics";
import type { FieldDataResult, FieldMetric, FieldMetricKey, Rating, Strategy } from "../../types/performance";

interface Props {
  fieldData: FieldDataResult;
  strategy: Strategy;
}

const KEYS: FieldMetricKey[] = ["lcp", "inp", "cls", "fcp", "ttfb"];
const CORE_VITALS: FieldMetricKey[] = ["lcp", "inp", "cls"];
const RATINGS: Rating[] = ["good", "warning", "poor"];
const SHARE_LABELS = ["Good", "Needs improvement", "Poor"];

/** Formats a real-user value the way PageSpeed Insights shows it ("2.1 s", "186 ms", "0.05"). */
function formatField(key: FieldMetricKey, value: number): string {
  if (key === "cls") return value.toFixed(2);
  if (key === "inp") return `${Math.round(value).toLocaleString()} ms`;
  return `${(Math.round(value / 100) / 10).toFixed(1)} s`;
}

/**
 * Google's Core Web Vitals assessment: passed only when LCP, INP and CLS are all good at the 75th
 * percentile (a vital with no data doesn't count against the page).
 */
function assessment(metrics: Partial<Record<FieldMetricKey, FieldMetric>>): boolean | null {
  const vitals = CORE_VITALS.map((k) => metrics[k]).filter((m): m is FieldMetric => m !== undefined);
  return vitals.length > 0 ? vitals.every((m) => m.rating === "good") : null;
}

function Notice({ icon: Icon, children }: { icon: typeof Users; children: ReactNode }) {
  return (
    <div className="field-notice">
      <Icon size={18} />
      <p>{children}</p>
    </div>
  );
}

export default function FieldDataCard({ fieldData, strategy }: Props) {
  const passed = fieldData.status === "ok" ? assessment(fieldData.data.metrics) : null;

  return (
    <section className="card field-card" id="real-users">
      <div className="card-header">
        <div className="card-title">
          <h3>Real-user experience</h3>
          {passed !== null && (
            <span className={`pill ${passed ? "good" : "poor"}`}>
              <span className="dot" />
              Core Web Vitals {passed ? "passed" : "failed"}
            </span>
          )}
        </div>
        <span className="muted-note">
          Chrome UX Report · real {strategy} Chrome users · last 28 days
        </span>
      </div>

      {fieldData.status === "no-key" && (
        <Notice icon={KeyRound}>
          Add a free PageSpeed Insights API key to see how real Chrome users experience this page, including INP.
          Put <code>PAGESPEED_API_KEY=your-key</code> in <code>perfscope/.env</code> and restart PerfScope.
        </Notice>
      )}
      {fieldData.status === "none" && (
        <Notice icon={Users}>
          Google doesn't have enough real-user data for this page or its site yet. This is normal for new or
          low-traffic sites. The lab results above still apply.
        </Notice>
      )}
      {fieldData.status === "error" && (
        <Notice icon={CircleAlert}>Couldn't load real-user data: {fieldData.message}</Notice>
      )}

      {fieldData.status === "ok" && (
        <>
          {fieldData.data.scope === "origin" && (
            <p className="muted-note field-scope">
              This exact page doesn't have enough traffic on its own, so these numbers cover the whole site.
            </p>
          )}
          <div className="stat-tiles five">
            {KEYS.map((key) => {
              const metric = fieldData.data.metrics[key];
              return (
                <div className="stat-tile" key={key} title={METRIC_INFO[key].description}>
                  <span>{METRIC_INFO[key].label}</span>
                  {metric ? (
                    <>
                      <strong className={metric.rating}>{formatField(key, metric.p75)}</strong>
                      <div className="field-dist" aria-label="Share of visits by rating">
                        {metric.distribution.map((share, i) => (
                          <i
                            key={RATINGS[i]}
                            style={{ flexGrow: share, background: RATING_COLORS[RATINGS[i]] }}
                            title={`${SHARE_LABELS[i]}: ${Math.round(share * 100)}% of visits`}
                          />
                        ))}
                      </div>
                      <span className="field-share">{Math.round(metric.distribution[0] * 100)}% of visits good</span>
                    </>
                  ) : (
                    <strong className="field-missing">No data</strong>
                  )}
                </div>
              );
            })}
          </div>
          <p className="muted-note field-scope">
            Values are the 75th percentile of real visits — the numbers Google uses for Core Web Vitals in Search.
          </p>
        </>
      )}
    </section>
  );
}
