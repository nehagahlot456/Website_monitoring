import { useState } from "react";
import { ArrowRight, ChevronUp, Wrench } from "lucide-react";
import { RATING_COLORS } from "../../lib/colors";
import type { Impact, Issue, Recommendation } from "../../types/performance";
import { RingGauge } from "./charts";

interface Props {
  issues: Issue[];
  recommendations: Recommendation[];
}

interface Opportunity {
  title: string;
  description: string;
  priority: Impact;
  detail?: string;
}

const SEVERITY_PRIORITY: Record<Issue["severity"], Impact> = { high: "High", medium: "Medium", low: "Low" };
const PRIORITY_ORDER: Impact[] = ["High", "Medium", "Low"];
const COLLAPSED_COUNT = 4;

/** Recommendations (ranked by estimated savings) first, then any other failing audits. */
function opportunitiesFrom(issues: Issue[], recommendations: Recommendation[]): Opportunity[] {
  const seen = new Set(recommendations.map((r) => r.title));
  const detailOf = new Map(issues.map((i) => [i.title, i.impact]));
  return [
    ...recommendations.map((r) => ({ ...r, priority: r.impact, detail: detailOf.get(r.title) })),
    ...issues
      .filter((i) => !seen.has(i.title))
      .map((i) => ({ title: i.title, description: i.description, priority: SEVERITY_PRIORITY[i.severity], detail: i.impact })),
  ].sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority));
}

export default function OpportunitiesCard({ issues, recommendations }: Props) {
  const [expanded, setExpanded] = useState(false);
  const items = opportunitiesFrom(issues, recommendations);
  const high = items.filter((i) => i.priority === "High").length;
  const ringColor = high > 0 ? RATING_COLORS.poor : items.length > 0 ? RATING_COLORS.warning : RATING_COLORS.good;
  const shown = expanded ? items : items.slice(0, COLLAPSED_COUNT);

  return (
    <section className={`card opportunities-card ${expanded ? "expanded" : ""}`} id="opportunities">
      <div className="card-header">
        <h3>Optimization Opportunities</h3>
      </div>

      {items.length === 0 ? (
        <div className="chart-empty">
          <p>No significant opportunities found — this page is in good shape. 🎉</p>
        </div>
      ) : (
        <div className="opportunities-body">
          <div className="opportunities-summary">
            <RingGauge fraction={1} color={ringColor} size={104} stroke={8}>
              <strong className="phone-score">{items.length}</strong>
              <span className="dial-caption">
                Opportunit{items.length === 1 ? "y" : "ies"}
                <br />
                found
              </span>
            </RingGauge>
            {items.length > COLLAPSED_COUNT && (
              <button type="button" className="primary-button small" onClick={() => setExpanded((e) => !e)}>
                {expanded ? (
                  <>
                    Show fewer <ChevronUp size={13} />
                  </>
                ) : (
                  <>
                    View all <ArrowRight size={13} />
                  </>
                )}
              </button>
            )}
          </div>

          <ul className="opportunity-list">
            {shown.map((item) => (
              <li key={item.title}>
                <details>
                  <summary>
                    <Wrench size={14} className="opportunity-icon" />
                    <span className="opportunity-title">{item.title}</span>
                    <span className={`priority ${item.priority.toLowerCase()}`}>{item.priority} priority</span>
                  </summary>
                  <p>
                    {item.description}
                    {item.detail && <em> {item.detail}</em>}
                  </p>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
