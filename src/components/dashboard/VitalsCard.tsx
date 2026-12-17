import { ArrowRight, CircleAlert, CircleCheck, Clock, Gauge, Hourglass, Image, LayoutPanelTop, MousePointerClick, Server, Timer, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { RATING_COLORS } from "../../lib/colors";
import {
  METRIC_INFO,
  RATING_LABEL,
  formatFieldMetric,
  formatMetric,
  formatRange,
  percentChange,
  rangeTitle,
  rateMetric,
  vitalsAssessment,
} from "../../lib/metrics";
import type {
  FieldData,
  FieldDataResult,
  FieldMetricKey,
  MetricKey,
  Metrics,
  PsiLab,
  PsiLabResult,
  Rating,
  ScanPoint,
  Strategy,
} from "../../types/performance";
import CountUpText from "../CountUp";
import { Delta } from "./charts";
import DeviceSwitch from "./DeviceSwitch";

interface Props {
  metrics: Metrics;
  /** Each metric's spread across the runs this report was picked from */
  ranges?: Partial<Record<MetricKey, [number, number]>>;
  runCount?: number;
  history: ScanPoint[];
  strategy: Strategy;
  fieldData?: FieldDataResult;
  psiLab?: PsiLabResult;
  onStrategyChange: (strategy: Strategy) => void;
  onViewDetails: () => void;
}

const ICONS: Record<MetricKey, { icon: LucideIcon; color: string }> = {
  fcp: { icon: Zap, color: "#3b82f6" },
  lcp: { icon: Image, color: "#8b5cf6" },
  inp: { icon: MousePointerClick, color: "#10b981" },
  cls: { icon: LayoutPanelTop, color: "#f59e0b" },
  ttfb: { icon: Server, color: "#64748b" },
  tti: { icon: Clock, color: "#06b6d4" },
  tbt: { icon: Hourglass, color: "#f43f5e" },
  speedIndex: { icon: Timer, color: "#0ea5e9" },
};

const RATINGS: Rating[] = ["good", "warning", "poor"];
const SHARE_LABELS = ["Good", "Needs improvement", "Poor"];

// The same tiles, in the same order, as the matching section of pagespeed.web.dev.
const FIELD_KEYS: FieldMetricKey[] = ["lcp", "inp", "cls", "fcp", "ttfb"];
const FIELD_CORE: FieldMetricKey[] = ["lcp", "inp", "cls"];
const LAB_KEYS: MetricKey[] = ["fcp", "lcp", "tbt", "cls", "speedIndex"];
const LOCAL_KEYS: MetricKey[] = ["fcp", "lcp", "cls", "tti", "tbt"];

interface Tile {
  key: MetricKey;
  value: string;
  rating: Rating | null;
  extra?: ReactNode;
}

interface View {
  tiles: Tile[];
  /** The headline: Google's pass/fail for real-user data, otherwise the worst lab rating */
  pill: { rating: Rating; label: string };
  summary: string;
  /** Where these numbers come from, shown under the tiles */
  source: string;
}

function worst(ratings: Rating[]): Rating {
  return ratings.reduce<Rating>((w, r) => (RATINGS.indexOf(r) > RATINGS.indexOf(w) ? r : w), "good");
}

/**
 * Real Chrome users (CrUX), straight from the PageSpeed Insights API: the same p75 values, Google
 * ratings and pass/fail as the "Discover what your real users are experiencing" section of PSI.
 * TBT has no real-user equivalent, so it's the report's lab value, marked as such.
 */
function fieldView(data: FieldData, strategy: Strategy, labTbt: number | null | undefined): View {
  const fieldTiles = FIELD_KEYS.map((key): Tile => {
    const m = data.metrics[key];
    if (!m) return { key, value: "No data", rating: null };
    return {
      key,
      value: formatFieldMetric(key, m.p75),
      rating: m.rating,
      extra: (
        <>
          <div className="field-dist" aria-label="Share of visits by rating">
            {m.distribution.map((share, i) => (
              <i
                key={RATINGS[i]}
                style={{ flexGrow: share, background: RATING_COLORS[RATINGS[i]] }}
                title={`${SHARE_LABELS[i]}: ${Math.round(share * 100)}% of visits`}
              />
            ))}
          </div>
          <span className="field-share">{Math.round(m.distribution[0] * 100)}% of visits good</span>
        </>
      ),
    };
  });
  const tbtTile: Tile = {
    key: "tbt",
    value: formatMetric("tbt", labTbt),
    rating: rateMetric("tbt", labTbt, strategy),
    extra: (
      <span className="metric-range" title="Real-user data has no TBT; this is the lab test's value.">
        Lab test
      </span>
    ),
  };
  // After CLS, so the three core vitals stay together and TBT sits next to them.
  const tiles = [...fieldTiles.slice(0, 3), tbtTile, ...fieldTiles.slice(3)];
  // Google's rule: passed only when every core vital that has data is good at p75.
  const core = FIELD_CORE.flatMap((k) => (data.metrics[k] ? [data.metrics[k].rating] : []));
  const passed = core.every((r) => r === "good");
  return {
    tiles,
    pill: passed ? { rating: "good", label: "Passed" } : { rating: "poor", label: "Failed" },
    summary: passed
      ? "This page passes Google's Core Web Vitals assessment (LCP, INP and CLS are all good)."
      : "This page fails Google's Core Web Vitals assessment. Start with the metrics marked Poor or Needs improvement.",
    source:
      `Real ${strategy} Chrome users, 75th percentile over the last 28 days (Chrome UX Report)` +
      (data.scope === "origin" ? ", for the whole site because this page alone has too little traffic" : "") +
      ". Same data as PageSpeed Insights' real-user section and Search Console.",
  };
}

/** Google's own Lighthouse run (PSI's lab section), used when there's no real-user data. */
function psiLabView(lab: PsiLab, strategy: Strategy, why: string): View {
  const tiles = LAB_KEYS.map((key): Tile => {
    const value = lab.metrics[key];
    return { key, value: formatMetric(key, value), rating: rateMetric(key, value, strategy) };
  });
  const rating = worst(tiles.flatMap((t) => (t.rating ? [t.rating] : [])));
  return {
    tiles,
    pill: { rating, label: RATING_LABEL[rating] },
    summary: `${why} Showing Google's lab test instead. Lab tests can't measure INP, so TBT stands in for it.`,
    source: "Google's lab test on PageSpeed Insights' servers: the same run as the Diagnose performance issues section of pagespeed.web.dev.",
  };
}

/** No Google data at all: this computer's Lighthouse runs, labeled as such. */
function localView(metrics: Metrics, strategy: Strategy, ranges: Props["ranges"], runCount: number, history: ScanPoint[], why: string): View {
  const previous = history.length >= 2 ? history[history.length - 2].metrics : null;
  const tiles = LOCAL_KEYS.map((key): Tile => {
    const value = metrics[key] ?? null;
    const range = runCount > 1 ? formatRange(key, ranges?.[key]) : null;
    return {
      key,
      value: formatMetric(key, value),
      rating: rateMetric(key, value, strategy),
      extra: (
        <>
          <Delta value={percentChange(value, previous?.[key])} suffix="vs. previous scan" />
          {range && (
            <span className="metric-range" title={rangeTitle(runCount)}>
              {runCount} runs: {range}
            </span>
          )}
        </>
      ),
    };
  });
  const rating = vitalsAssessment(metrics, strategy);
  return {
    tiles,
    pill: { rating, label: RATING_LABEL[rating] },
    summary: `${why} These numbers were measured on this computer, so they won't match PageSpeed Insights.`,
    source: "Lighthouse lab runs on this computer (median run).",
  };
}

function noFieldReason(fieldData: FieldDataResult | undefined): string {
  if (!fieldData || fieldData.status === "no-key") return "No PageSpeed Insights API key is set (PAGESPEED_API_KEY).";
  if (fieldData.status === "none") return "Google has no real-user data for this page or its site yet (too little traffic).";
  if (fieldData.status === "error") return `Couldn't load Google's real-user data: ${fieldData.message}`;
  return "";
}

export default function VitalsCard({
  metrics,
  ranges,
  runCount = 1,
  history,
  strategy,
  fieldData,
  psiLab,
  onStrategyChange,
  onViewDetails,
}: Props) {
  const why = noFieldReason(fieldData);
  const view =
    fieldData?.status === "ok"
      ? fieldView(fieldData.data, strategy, metrics.tbt)
      : psiLab?.status === "ok"
        ? psiLabView(psiLab.data, strategy, why)
        : localView(metrics, strategy, ranges, runCount, history, why);

  return (
    <section className="card vitals-card" id="vitals">
      <div className="card-header">
        <div className="card-title">
          <h3>Core Web Vitals</h3>
          <span className={`pill ${view.pill.rating}`}>
            <span className="dot" />
            {view.pill.label}
          </span>
        </div>
        <DeviceSwitch value={strategy} onChange={onStrategyChange} />
      </div>

      <div className={`vital-tiles${view.tiles.length === 6 ? " six" : ""}`}>
        {view.tiles.map(({ key, value, rating, extra }) => {
          const { icon: Icon, color } = ICONS[key];
          return (
            <div className={`vital-tile ${rating ?? ""}`} key={key} title={METRIC_INFO[key].description}>
              <div className="vital-tile-head">
                <span className="vital-tile-icon" style={{ color, background: `${color}1f` }}>
                  <Icon size={17} />
                </span>
                <span className="vital-tile-name">{METRIC_INFO[key].label}</span>
              </div>
              <strong className="vital-tile-value">
                <CountUpText text={value} />
              </strong>
              {rating && (
                <span className={`vital-tile-rating ${rating}`}>
                  <span className="dot" />
                  {RATING_LABEL[rating]}
                </span>
              )}
              {extra}
            </div>
          );
        })}
      </div>

      <div className={`vitals-summary ${view.pill.rating}`}>
        {view.pill.rating === "good" ? <CircleCheck size={17} /> : <CircleAlert size={17} />}
        <span>{view.summary}</span>
        <button type="button" className="chip-button" onClick={onViewDetails}>
          <Gauge size={13} /> View all metrics <ArrowRight size={13} />
        </button>
      </div>
      <p className="muted-note field-scope">Source: {view.source}</p>
    </section>
  );
}
