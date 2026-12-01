import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SERIES_COLORS } from "../../lib/colors";
import { METRIC_INFO, formatMetric, formatRange, percentChange, rangeTitle, scanLabeler } from "../../lib/metrics";
import type { MetricKey, Metrics, ScanPoint } from "../../types/performance";
import { Delta } from "./charts";

interface Props {
  metrics: Metrics;
  /** Each metric's spread across the runs this report was picked from */
  ranges?: Partial<Record<MetricKey, [number, number]>>;
  runCount?: number;
  history: ScanPoint[];
}

const SERIES = [
  { key: "speedIndex", label: "Speed Index" },
  { key: "fcp", label: "First Contentful Paint" },
  { key: "lcp", label: "Largest Contentful Paint" },
] as const;

const TILES: MetricKey[] = ["ttfb", "fcp", "lcp", "tti", "tbt"];

export default function LoadPerformanceCard({ metrics, ranges, runCount = 1, history }: Props) {
  const labelOf = scanLabeler(history.map((h) => h.createdAt));
  const previous = history.length >= 2 ? history[history.length - 2].metrics : null;
  // One point per saved scan; the chart needs at least two before there's a trend to draw.
  const data = history.map((h) => ({
    label: labelOf(h.createdAt),
    at: h.createdAt,
    speedIndex: h.metrics.speedIndex,
    fcp: h.metrics.fcp,
    lcp: h.metrics.lcp,
  }));

  return (
    <section className="card load-card" id="load-performance">
      <div className="card-header">
        <h3>Page Load Performance</h3>
        <div className="chart-legend">
          {SERIES.map((s) => (
            <span key={s.key}>
              <i style={{ background: SERIES_COLORS[s.key] }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <div className="load-chart">
        {data.length < 2 ? (
          <div className="chart-empty">
            <p>
              Scan this page again to see how its load milestones change over time.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={data} margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--chart-axis)", fontSize: 11 }} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={48}
                tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}s`}
              />
              <Tooltip
                contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", boxShadow: "var(--shadow-lg)", fontSize: 12 }}
                labelFormatter={(_label, payload) =>
                  payload?.[0] ? new Date((payload[0].payload as { at: string }).at).toLocaleString() : ""
                }
                formatter={(value, name) => [
                  formatMetric("lcp", Number(value)),
                  SERIES.find((s) => s.key === name)?.label ?? name,
                ]}
              />
              {SERIES.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={SERIES_COLORS[s.key]}
                  strokeWidth={2.2}
                  dot={{ r: 3, strokeWidth: 0, fill: SERIES_COLORS[s.key] }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="stat-tiles five">
        {TILES.map((key) => (
          <div className="stat-tile" key={key} title={METRIC_INFO[key].description}>
            <span>{METRIC_INFO[key].label}</span>
            <strong>
              {formatMetric(key, metrics[key])}
              <Delta value={percentChange(metrics[key], previous?.[key])} />
            </strong>
            {runCount > 1 && formatRange(key, ranges?.[key]) && (
              <span className="metric-range" title={rangeTitle(runCount)}>
                {runCount} runs: {formatRange(key, ranges?.[key])}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
