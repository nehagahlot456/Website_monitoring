import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { resourceColor } from "../../lib/colors";
import { formatSize } from "../../lib/metrics";
import { pageWeightOf } from "../../lib/pageWeight";
import type { PerformanceResult } from "../../types/performance";

interface Props {
  result: PerformanceResult;
}

export default function ResourceCard({ result }: Props) {
  const slices = pageWeightOf(result).filter((s) => s.size > 0);
  const total = slices.reduce((sum, s) => sum + s.size, 0);
  const totalLabel = formatSize(total).split(" ");

  return (
    <section className="card resource-card" id="resources">
      <div className="card-header">
        <h3>Resource Breakdown</h3>
      </div>

      {slices.length === 0 ? (
        <div className="chart-empty">
          <p>No resource data was recorded for this scan.</p>
        </div>
      ) : (
        <div className="resource-body">
          <div className="donut">
            <ResponsiveContainer width="100%" height={170}>
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="size"
                  nameKey="label"
                  innerRadius={56}
                  outerRadius={78}
                  paddingAngle={slices.length > 1 ? 2 : 0}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                >
                  {slices.map((s, i) => (
                    <Cell key={s.type} fill={resourceColor(s.type, i)} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", boxShadow: "var(--shadow-lg)", fontSize: 12 }}
                  formatter={(value) => formatSize(Number(value))}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center">
              <span>Total size</span>
              <strong>{totalLabel[0]}</strong>
              <span>{totalLabel[1]}</span>
            </div>
          </div>

          <ul className="resource-legend">
            {slices.map((s, i) => (
              <li key={s.type} title={s.requests !== null ? `${s.requests} request${s.requests === 1 ? "" : "s"}` : undefined}>
                <i style={{ background: resourceColor(s.type, i) }} />
                <span className="resource-label">{s.label}</span>
                <span>{formatSize(s.size)}</span>
                <span className="muted">{Math.round((s.size / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
