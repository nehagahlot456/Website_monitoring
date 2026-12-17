import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RATING_COLORS } from "../../lib/colors";
import { rateScore, scanLabeler, scoreLabel } from "../../lib/metrics";
import type { ScanPoint } from "../../types/performance";
import { useCountUp } from "../../lib/useCountUp";
import { Delta, SpeedGauge } from "./charts";

interface Props {
  score: number;
  history: ScanPoint[];
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: { score: number };
}

/** A scan's dot, colored by the rating of that scan's score. */
function ScoreDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  return <circle cx={cx} cy={cy} r={4} fill={RATING_COLORS[rateScore(payload.score)]} stroke="white" strokeWidth={1.5} />;
}

export default function ScoreCard({ score, history }: Props) {
  const rating = rateScore(score);
  // The dial sweeps up to the real score as the card appears.
  const shown = useCountUp(score);
  const previous = history.length >= 2 ? history[history.length - 2].score : null;
  const labelOf = scanLabeler(history.map((h) => h.createdAt));
  const data = history.map((h) => ({ label: labelOf(h.createdAt), at: h.createdAt, score: h.score }));

  return (
    <section className="card score-card" id="page-speed">
      <div className="card-header">
        <h3>Performance Score</h3>
      </div>

      <div className={`speed-gauge ${rating}`}>
        <SpeedGauge score={shown} />
        <div className="speed-gauge-value">
          <strong aria-label={String(score)}>{shown}</strong>
          <span>/100</span>
          <em className={rating}>{scoreLabel(score)}</em>
        </div>
      </div>

      <div className="score-trend">
        {previous === null ? (
          <p className="muted-note">Scan this page again to track how the score changes.</p>
        ) : (
          <>
            <Delta
              value={score - previous}
              lowerIsBetter={false}
              unit={Math.abs(score - previous) === 1 ? " point" : " points"}
            />
            <span className="muted-note">vs previous scan</span>
            {/* Every scan's score on a fixed 0–100 scale, with Lighthouse's rating boundaries
                (90 = good, 50 = needs improvement), so the line's height means something. */}
            <div className="score-chart" aria-label={`Score over the last ${history.length} scans`}>
              <ResponsiveContainer width="100%" height={130}>
                <LineChart data={data} margin={{ top: 8, right: 8, left: -26, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 50, 90]}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                  />
                  <ReferenceLine y={90} stroke={RATING_COLORS.good} strokeDasharray="4 4" strokeOpacity={0.6} />
                  <ReferenceLine y={50} stroke={RATING_COLORS.warning} strokeDasharray="4 4" strokeOpacity={0.6} />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", boxShadow: "var(--shadow-lg)", fontSize: 11, padding: "6px 9px" }}
                    labelStyle={{ marginBottom: 2, color: "var(--text-2)" }}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]
                        ? new Date((payload[0].payload as { at: string }).at).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : ""
                    }
                    formatter={(value) => {
                      const s = Number(value);
                      return [`${s} (${scoreLabel(s)})`, "Score"];
                    }}
                  />
                  <Line
                    type="linear"
                    dataKey="score"
                    stroke="var(--muted)"
                    strokeWidth={2}
                    dot={<ScoreDot />}
                    activeDot={{ r: 6 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
