import { useId, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

/** Point on a circle, with 0° at 12 o'clock and angles growing clockwise. */
function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${large} 1 ${end.x} ${end.y}`;
}

interface RingProps {
  /** 0–1 */
  fraction: number;
  color: string;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}

/** A 300° ring open at the bottom (the Core Web Vitals dials). */
export function RingGauge({ fraction, color, size = 150, stroke = 11, children }: RingProps) {
  const r = (size - stroke) / 2;
  const c = size / 2;
  const START = -150;
  const SWEEP = 300;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className="ring-gauge" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <path d={arcPath(c, c, r, START, START + SWEEP)} className="gauge-track" strokeWidth={stroke} />
        {f > 0 && (
          <path
            d={arcPath(c, c, r, START, START + SWEEP * f)}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
          />
        )}
      </svg>
      <div className="ring-gauge-content">{children}</div>
    </div>
  );
}

/** The Page Speed dial: a 240° arc whose color runs red → amber → green, filled up to the score. */
export function SpeedGauge({ score, size = 210 }: { score: number; size?: number }) {
  const id = useId();
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = size / 2;
  const START = -120;
  const SWEEP = 240;
  const s = Math.max(0, Math.min(100, score));
  const end = START + (SWEEP * s) / 100;
  const knob = polar(c, c, r, end);
  const tick = polar(c, c, r - stroke - 4, 0);

  return (
    <svg
      width={size}
      height={size * 0.86}
      viewBox={`0 0 ${size} ${size * 0.86}`}
      role="img"
      aria-label={`Performance score ${s} out of 100`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="35%" stopColor="#f59e0b" />
          <stop offset="65%" stopColor="#facc15" />
          <stop offset="85%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <path d={arcPath(c, c, r, START, START + SWEEP)} className="gauge-track" strokeWidth={stroke} />
      {s > 0 && (
        <path
          d={arcPath(c, c, r, START, end)}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
        />
      )}
      <circle cx={knob.x} cy={knob.y} r={stroke / 2 + 3} className="gauge-knob" />
      <text x={tick.x} y={tick.y + 4} textAnchor="middle" className="gauge-tick">
        50
      </text>
    </svg>
  );
}

interface SparklineProps {
  values: number[];
  color: string;
  width?: number;
  height?: number;
  /** Fill the area under the line */
  area?: boolean;
}

/** A small trend line; renders nothing until there are at least two points. */
export function Sparkline({ values, color, width = 120, height = 34, area = false }: SparklineProps) {
  const id = useId();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const points = values.map((v, i) => ({
    x: (i / (values.length - 1)) * width,
    y: pad + (1 - (v - min) / span) * (height - pad * 2),
  }));
  const line = points.map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  return (
    <svg
      className="sparkline"
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {area && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={`${line} L ${width} ${height} L 0 ${height} Z`} fill={`url(#${id})`} />
        </>
      )}
      <path d={line} fill="none" stroke={color} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface DeltaProps {
  /** Percent (or points, with `unit`) change; null renders nothing */
  value: number | null;
  /** True when a lower value is an improvement (timings), false for scores */
  lowerIsBetter?: boolean;
  unit?: string;
  suffix?: string;
}

/** "↓ 18%" style change indicator, green when the change is an improvement. */
export function Delta({ value, lowerIsBetter = true, unit = "%", suffix }: DeltaProps) {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Math.round(Math.abs(value));
  if (rounded === 0) {
    return (
      <span className="delta neutral">
        No change
        {suffix && <span className="delta-suffix"> {suffix}</span>}
      </span>
    );
  }
  const improved = lowerIsBetter ? value < 0 : value > 0;
  const Icon = value < 0 ? ArrowDown : ArrowUp;
  return (
    <span className={`delta ${improved ? "better" : "worse"}`}>
      <Icon size={12} strokeWidth={2.5} />
      {rounded}
      {unit}
      {suffix && <span className="delta-suffix"> {suffix}</span>}
    </span>
  );
}
