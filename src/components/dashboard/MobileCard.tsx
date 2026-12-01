import { Link } from "react-router-dom";
import { ArrowRight, Smartphone } from "lucide-react";
import { RATING_COLORS } from "../../lib/colors";
import {
  RATING_LABEL,
  formatMetric,
  rateMetric,
  rateScore,
  scoreLabel,
  vitalKeys,
  vitalsAssessment,
} from "../../lib/metrics";
import { reportPath } from "../../lib/history";
import type { ScanPoint } from "../../types/performance";
import { RingGauge } from "./charts";

interface Props {
  /** Latest mobile scan of this page, if there is one */
  mobile: ScanPoint | undefined;
  /** Link that runs a mobile scan of this page */
  scanPath: string;
  /** True when the report on screen is itself that mobile scan */
  isCurrent: boolean;
}

export default function MobileCard({ mobile, scanPath, isCurrent }: Props) {
  if (!mobile) {
    return (
      <section className="card mobile-card" id="mobile">
        <div className="card-header">
          <h3>Mobile Performance</h3>
        </div>
        <div className="mobile-empty">
          <div className="phone phone-empty">
            <Smartphone size={34} />
          </div>
          <div>
            <p>
              No mobile scan of this page yet. Mobile audits use a mid-range phone on a throttled 4G
              connection — the same profile PageSpeed Insights uses.
            </p>
            <Link to={scanPath} className="primary-button">
              Run a mobile scan <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const { metrics, score } = mobile;
  const rating = rateScore(score);
  const assessment = vitalsAssessment(metrics, "mobile");
  const keys = vitalKeys(metrics);

  return (
    <section className="card mobile-card" id="mobile">
      <div className="card-header">
        <h3>Mobile Performance</h3>
        {!isCurrent && (
          <Link to={reportPath(mobile.id)} className="card-link">
            Open mobile report <ArrowRight size={13} />
          </Link>
        )}
      </div>

      <div className="mobile-body">
        <div className="phone">
          <div className="phone-notch" />
          <RingGauge fraction={score / 100} color={RATING_COLORS[rating]} size={112} stroke={9}>
            <strong className="phone-score">{score}</strong>
            <span className="dial-caption">/100</span>
            <span className={`dial-rating ${rating}`}>{scoreLabel(score)}</span>
          </RingGauge>
          <span className="phone-date">{new Date(mobile.createdAt).toLocaleDateString()}</span>
        </div>

        <div className="stat-tiles two">
          {(["lcp", "fcp", "tbt"] as const).map((key) => {
            const r = rateMetric(key, metrics[key], "mobile") ?? "good";
            return (
              <div className="stat-tile" key={key}>
                <span>Mobile {key === "lcp" ? "LCP" : key === "fcp" ? "FCP" : "TBT"}</span>
                <strong className={r}>{formatMetric(key, metrics[key])}</strong>
              </div>
            );
          })}
          <div className="stat-tile">
            <span>Core Web Vitals</span>
            <strong className={`${assessment} verdict`}>{RATING_LABEL[assessment]}</strong>
            <div className="mini-bars" aria-hidden="true">
              {keys.map((key) => (
                <i key={key} className={rateMetric(key, metrics[key], "mobile") ?? "good"} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
