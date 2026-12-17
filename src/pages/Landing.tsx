import { useCallback, useRef, useState, type CSSProperties, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Braces,
  Bug,
  Database,
  FileSearch,
  Gauge,
  Globe,
  Layers,
  LayoutPanelTop,
  LineChart,
  Monitor,
  MousePointerClick,
  Network,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Waypoints,
  Wrench,
  Zap,
} from "lucide-react";
import HeroCore, { type HeroCoreControl } from "../components/landing/HeroCore";
import { BrandMark } from "../components/Sidebar";
import ThemeToggle from "../components/ThemeToggle";
import { SpeedGauge } from "../components/dashboard/charts";
import { mockPerformance } from "../data/mockPerformance";
import { describeUrlProblem, normalizeUrl } from "../lib/analyze";
import { resultsPath } from "../lib/history";
import { formatMetric, rateMetric, rateScore, scoreLabel } from "../lib/metrics";
import { useLandingMotion } from "../lib/useLandingMotion";
import { useMagnetic } from "../lib/useMagnetic";
import type { Strategy } from "../types/performance";

const HEADLINE = [["Understand"], ["Every", "Millisecond."]];

/* ---------------------------------------------------------------------------------------------- */
/* The metrics PerfScope measures. Thresholds are Google's published ones (web.dev); nothing here  */
/* is a measurement.                                                                              */
/* ---------------------------------------------------------------------------------------------- */

interface MetricCard {
  key: string;
  name: string;
  icon: typeof Activity;
  what: string;
  /** Google's limits: good up to `good`, poor above `poor` */
  limits?: { good: number; poor: number; unit: string; decimals: number };
  note: string;
  status?: "soon";
}

const METRIC_CARDS: MetricCard[] = [
  {
    key: "LCP",
    name: "Largest Contentful Paint",
    icon: LayoutPanelTop,
    what: "When the page's main content has appeared.",
    limits: { good: 2.5, poor: 4, unit: "s", decimals: 1 },
    note: "Lab test and real Chrome users",
  },
  {
    key: "INP",
    name: "Interaction to Next Paint",
    icon: MousePointerClick,
    what: "How quickly the page answers a tap, click or key.",
    limits: { good: 200, poor: 500, unit: "ms", decimals: 0 },
    note: "From real Chrome users",
  },
  {
    key: "CLS",
    name: "Cumulative Layout Shift",
    icon: Layers,
    what: "How much the layout jumps while it loads.",
    limits: { good: 0.1, poor: 0.25, unit: "", decimals: 2 },
    note: "Lab test and real Chrome users",
  },
  {
    key: "FCP",
    name: "First Contentful Paint",
    icon: Zap,
    what: "When the first text or image is drawn.",
    limits: { good: 1.8, poor: 3, unit: "s", decimals: 1 },
    note: "Lab test and real Chrome users",
  },
  {
    key: "TTFB",
    name: "Time to First Byte",
    icon: Server,
    what: "How long the server takes to start answering.",
    limits: { good: 0.8, poor: 1.8, unit: "s", decimals: 1 },
    note: "Lab test and real Chrome users",
  },
  {
    key: "API",
    name: "API Response Time",
    icon: Braces,
    what: "Every fetch and XHR call the page makes, timed one by one.",
    note: "From the test's network log",
  },
  {
    key: "Backend",
    name: "Backend Latency",
    icon: Waypoints,
    what: "The server's response time. Lighthouse flags anything over 600 ms.",
    limits: { good: 600, poor: 600, unit: "ms", decimals: 0 },
    note: "Lighthouse's server-response audit",
  },
  {
    key: "DB",
    name: "Database Query Time",
    icon: Database,
    what: "How long each database query takes, traced from your server.",
    note: "Arrives with backend tracing",
    status: "soon",
  },
];

function MetricLimits({ limits }: { limits: NonNullable<MetricCard["limits"]> }) {
  const same = limits.good === limits.poor;
  return (
    <div className="mcard-limits">
      <div className="mcard-value">
        <span>{same ? "Flag over" : "Good ≤"}</span>
        <b data-count={limits.good} data-decimals={limits.decimals}>
          {limits.good.toFixed(limits.decimals)}
        </b>
        <em>{limits.unit}</em>
      </div>
      {!same && (
        <>
          <div className="mcard-bar" aria-hidden="true">
            <i className="good" />
            <i className="warning" />
            <i className="poor" />
          </div>
          <div className="mcard-scale">
            <span>
              ≤ {limits.good}
              {limits.unit}
            </span>
            <span>
              &gt; {limits.poor}
              {limits.unit}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

const STEPS = [
  { title: "Enter Website URL", text: "Any public address. Private and local addresses are blocked for safety.", icon: Globe },
  { title: "Analyze Website", text: "Google PageSpeed Insights runs Lighthouse; if it can't, PerfScope runs it 5 times and keeps the median.", icon: Gauge },
  { title: "Detect Performance Issues", text: "Every problem Lighthouse finds, ranked by its impact on your metrics.", icon: FileSearch },
  { title: "Understand Root Causes", text: "Each problem comes with proof: the exact files, scripts and requests behind it.", icon: Network },
  { title: "Improve Performance", text: "Fix, analyze again, and watch the score move over time.", icon: LineChart },
];

const FRONTEND = [
  { icon: Activity, title: "Core Web Vitals", text: "LCP, INP and CLS, rated like Google rates them" },
  { icon: Timer, title: "Page rendering", text: "First paint, main content and Speed Index" },
  { icon: Network, title: "Resource loading", text: "Every file in a network waterfall, by owner" },
  { icon: Braces, title: "JavaScript performance", text: "Blocking time and long tasks, file by file" },
  { icon: Monitor, title: "Browser performance", text: "Render-blocking files and layout shifts" },
];

const BACKEND: { icon: typeof Activity; title: string; text: string; status: "live" | "partial" | "soon" }[] = [
  { icon: Braces, title: "API response time", text: "Each fetch/XHR call's timing, from the network log", status: "live" },
  { icon: Server, title: "Server latency", text: "Time to First Byte, in the lab and for real users", status: "live" },
  { icon: Bug, title: "Errors and logs", text: "Browser console errors today; server logs next", status: "partial" },
  { icon: Waypoints, title: "Distributed traces", text: "Follow one request across your services", status: "soon" },
  { icon: Database, title: "Database queries", text: "Slow queries, traced from your server", status: "soon" },
];

const STATUS_LABEL = { live: "Live", partial: "Partly live", soon: "Coming soon" };

/* ---------------------------------------------------------------------------------------------- */

function AnalyzeForm() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [strategy, setStrategy] = useState<Strategy>("mobile");
  const [error, setError] = useState<string | null>(null);
  const magnet = useMagnetic<HTMLButtonElement>();

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = normalizeUrl(value);
    if (!url) {
      setError(describeUrlProblem(value));
      return;
    }
    // A real analysis: signed-out visitors log in first, then the test runs for this address.
    navigate(resultsPath(url, strategy));
  }

  return (
    <form className="lanalyze-card signal-ring" onSubmit={handleSubmit} noValidate>
      <div className={`lanalyze-field ${error ? "invalid" : ""}`}>
        <Globe size={20} />
        <input
          id="landing-url"
          type="url"
          inputMode="url"
          placeholder="https://your-website.com"
          aria-label="Website URL"
          aria-invalid={!!error}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
        />
        <span className="lanalyze-scan" aria-hidden="true" />
      </div>
      <div className="lanalyze-footer">
        <div className="banner-devices" role="radiogroup" aria-label="Device">
          {(["mobile", "desktop"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={strategy === s}
              className={strategy === s ? "active" : ""}
              onClick={() => setStrategy(s)}
            >
              {s === "mobile" ? <Smartphone size={13} /> : <Monitor size={13} />}
              {s === "mobile" ? "Mobile" : "Desktop"}
            </button>
          ))}
        </div>
        <button type="submit" className="banner-button" ref={magnet}>
          <Search size={16} /> Analyze
        </button>
      </div>
      {error && (
        <p className="banner-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** A preview of the dashboard, drawn from PerfScope's sample report and labelled as such. */
function DashboardPreview() {
  const navigate = useNavigate();
  const sample = mockPerformance;
  const rating = rateScore(sample.score);
  const vitals = (["lcp", "inp", "cls", "fcp", "ttfb"] as const).map((key) => ({
    key,
    value: formatMetric(key, sample.metrics[key]),
    rating: rateMetric(key, sample.metrics[key], "mobile"),
  }));
  const heaviest = Math.max(...sample.resources.map((r) => r.size));
  return (
    <div className="preview-stage">
      <div className="preview-frame">
        <div className="preview-chrome">
          <i />
          <i />
          <i />
          <span>perfscope / reports / example.com</span>
          <em>Sample report — not a live measurement</em>
        </div>
        <div className="preview-body">
          <aside className="preview-side" aria-hidden="true">
            {[Gauge, Activity, LineChart, Wrench, Network, Layers].map((Icon, i) => (
              <span key={i} className={i === 0 ? "on" : ""}>
                <Icon size={15} />
              </span>
            ))}
          </aside>
          <div className="preview-grid">
            <section className="preview-panel score">
              <h4>Performance score</h4>
              <div className={`speed-gauge ${rating}`}>
                <SpeedGauge score={sample.score} size={170} />
                <div className="speed-gauge-value">
                  <strong>{sample.score}</strong>
                  <span>/100</span>
                  <em className={rating}>{scoreLabel(sample.score)}</em>
                </div>
              </div>
            </section>
            <section className="preview-panel vitals">
              <h4>Core Web Vitals</h4>
              <div className="preview-vitals">
                {vitals.map((v) => (
                  <div key={v.key} className={`preview-vital ${v.rating ?? ""}`}>
                    <span>{v.key.toUpperCase()}</span>
                    <b>{v.value}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="preview-panel resources">
              <h4>Slowest requests</h4>
              {sample.resources.map((r) => (
                <div key={r.name} className="preview-request">
                  <span>{r.name}</span>
                  <i style={{ "--w": `${(r.size / heaviest) * 100}%` } as CSSProperties} />
                  <b>{r.duration} ms</b>
                </div>
              ))}
            </section>
            <section className="preview-panel issues">
              <h4>What to fix</h4>
              {sample.issues.map((issue) => (
                <div key={issue.title} className="preview-issue">
                  <span className={`impact-badge ${issue.severity === "high" ? "high" : "medium"}`}>
                    {issue.severity === "high" ? "High" : "Medium"}
                  </span>
                  <span>{issue.title}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      </div>
      <button type="button" className="secondary-button preview-open" onClick={() => navigate("/results?demo=1")}>
        Open the full sample report <ArrowUpRight size={15} />
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

/**
 * The public front page (signed-out visitors at "/"): the 3D performance core, then what PerfScope
 * measures, how it works, front- and back-end monitoring, and a preview of the dashboard. Every
 * button does something real; every number is either Google's published threshold or labelled sample data.
 */
export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const core = useRef<HeroCoreControl | null>(null);
  const onHeroProgress = useCallback((p: number) => core.current?.setProgress(p), []);
  useLandingMotion(root, onHeroProgress);
  const ctaMagnet = useMagnetic<HTMLAnchorElement>(0.2);

  return (
    <div className="landing" ref={root}>
      <header className="lnav">
        <a href="#top" className="brand">
          <div className="brand-mark">
            <BrandMark />
          </div>
          <div className="brand-name">PerfScope</div>
        </a>
        <nav aria-label="Sections">
          <a href="#platform">Platform</a>
          <a href="#how">How it works</a>
          <a href="#monitoring">Monitoring</a>
          <a href="#dashboard">Dashboard</a>
        </nav>
        <div className="lnav-actions">
          <ThemeToggle />
          <Link to="/login" className="lnav-login">
            Log in
          </Link>
          <Link to="/signup" className="lnav-cta">
            Get started <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      {/* HERO */}
      <section className="lhero" id="top">
        <HeroCore control={core} />
        <div className="lhero-copy">
          <span className="leyebrow">
            <Sparkles size={13} /> Website performance monitoring
          </span>
          <h1 className="lhero-title" aria-label="Understand Every Millisecond.">
            {HEADLINE.map((line, l) => (
              <span className="reveal-line" key={l} aria-hidden="true">
                {line.map((word, w) => (
                  <span className="reveal-word" key={word} style={{ "--i": l * 2 + w } as CSSProperties}>
                    {word}
                  </span>
                ))}
              </span>
            ))}
          </h1>
          <p className="lhero-text">
            PerfScope tests any website with Google's Lighthouse, measures Core Web Vitals and every network request,
            and shows exactly what slows it down, with the proof and the fix.
          </p>
          <div className="lhero-ctas">
            <a href="#analyze" className="lcta-primary" ref={ctaMagnet}>
              Analyze Your Website <ArrowRight size={16} />
            </a>
            <a href="#platform" className="lcta-secondary">
              Explore Platform
            </a>
          </div>
          <ul className="lhero-trust">
            <li>
              <ShieldCheck size={14} /> Lighthouse 13
            </li>
            <li>
              <ShieldCheck size={14} /> PageSpeed Insights
            </li>
            <li>
              <ShieldCheck size={14} /> Chrome UX Report
            </li>
          </ul>
        </div>
        <a href="#analyze" className="lscroll" aria-label="Scroll to analyze">
          <span />
        </a>
      </section>

      {/* ANALYZE */}
      <section className="lsection lanalyze" id="analyze">
        <div className="lsection-head" data-reveal>
          <span className="leyebrow">Try it now</span>
          <h2>Paste an address. Get the truth.</h2>
          <p>
            A real Lighthouse test, the same one PageSpeed Insights runs. Sign in once and your report is saved, so you
            can track every change.
          </p>
        </div>
        <div data-reveal>
          <AnalyzeForm />
        </div>
        <ol className="lanalyze-stages" data-stagger>
          {["Check the address is public", "Load it in real Chrome", "Measure every metric", "Rank what to fix"].map(
            (stage, i) => (
              <li key={stage}>
                <b>{String(i + 1).padStart(2, "0")}</b> {stage}
              </li>
            ),
          )}
        </ol>
      </section>

      {/* METRICS */}
      <section className="lsection" id="platform">
        <div className="lsection-head" data-reveal>
          <span className="leyebrow">What PerfScope measures</span>
          <h2>Every millisecond, accounted for.</h2>
          <p>Each metric rated against Google's own limits, from the first byte to the last layout shift.</p>
        </div>
        <div className="mcards" data-stagger>
          {METRIC_CARDS.map((m) => (
            <article key={m.key} className={`mcard bento-tile${m.status ? " soon" : ""}`}>
              <div className="mcard-head">
                <span className="mcard-icon">
                  <m.icon size={17} />
                </span>
                {m.status === "soon" ? <span className="mcard-badge">Coming soon</span> : <span className="mcard-key">{m.key}</span>}
              </div>
              <h3>{m.name}</h3>
              <p>{m.what}</p>
              {m.limits ? (
                <MetricLimits limits={m.limits} />
              ) : m.key === "API" ? (
                <div className="mcard-waterfall" aria-hidden="true">
                  {[
                    [4, 38],
                    [18, 30],
                    [26, 52],
                    [44, 26],
                  ].map(([start, width], i) => (
                    <i key={i} style={{ "--start": `${start}%`, "--w": `${width}%`, "--i": i } as CSSProperties} />
                  ))}
                </div>
              ) : (
                <div className="mcard-soon" aria-hidden="true">
                  <Database size={28} />
                </div>
              )}
              <small>{m.note}</small>
            </article>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="lsection how" id="how">
        <div className="lsection-head" data-reveal>
          <span className="leyebrow">How it works</span>
          <h2>From an address to a faster site.</h2>
        </div>
        <div className="how-track">
          <div className="how-line" aria-hidden="true">
            <i className="how-line-fill" />
            <span className="how-flow" />
          </div>
          <ol className="how-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="how-step">
                <span className="how-node">
                  <s.icon size={20} />
                </span>
                <b>{String(i + 1).padStart(2, "0")}</b>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FRONTEND AND BACKEND MONITORING */}
      <section className="lsection" id="monitoring">
        <div className="lsection-head" data-reveal>
          <span className="leyebrow">Frontend and backend</span>
          <h2>From the browser to the database.</h2>
          <p>What happens in the browser is measured today. The backend is arriving piece by piece, and is marked as such.</p>
        </div>

        <div className="flow" data-reveal aria-label="Browser, server, API and database">
          {[
            { icon: Monitor, name: "Browser", tag: "Measured", live: true },
            { icon: Server, name: "Server", tag: "Measured", live: true },
            { icon: Braces, name: "API", tag: "Measured", live: true },
            { icon: Database, name: "Database", tag: "Coming soon", live: false },
          ].map((n, i, all) => (
            <div key={n.name} className="flow-part">
              <div className={`flow-node${n.live ? "" : " soon"}`}>
                <n.icon size={22} />
                <b>{n.name}</b>
                <small>{n.tag}</small>
              </div>
              {i < all.length - 1 && (
                <div className={`flow-link${all[i + 1].live ? "" : " soon"}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="monitor-grid">
          <article className="monitor-panel bento-tile" data-reveal>
            <header>
              <span className="monitor-kicker front">Frontend monitoring</span>
              <h3>What your visitors feel</h3>
            </header>
            <ul>
              {FRONTEND.map((f) => (
                <li key={f.title}>
                  <span className="monitor-icon">
                    <f.icon size={16} />
                  </span>
                  <span>
                    <b>{f.title}</b>
                    <small>{f.text}</small>
                  </span>
                  <em className="status live">Live</em>
                </li>
              ))}
            </ul>
          </article>
          <article className="monitor-panel bento-tile" data-reveal>
            <header>
              <span className="monitor-kicker back">Backend monitoring</span>
              <h3>What your servers do</h3>
            </header>
            <ul>
              {BACKEND.map((b) => (
                <li key={b.title}>
                  <span className="monitor-icon">
                    <b.icon size={16} />
                  </span>
                  <span>
                    <b>{b.title}</b>
                    <small>{b.text}</small>
                  </span>
                  <em className={`status ${b.status}`}>{STATUS_LABEL[b.status]}</em>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>

      {/* DASHBOARD PREVIEW */}
      <section className="lsection" id="dashboard">
        <div className="lsection-head" data-reveal>
          <span className="leyebrow">The dashboard</span>
          <h2>Built like an observability tool.</h2>
          <p>Scores, vitals, every request and a ranked fix list, all on one screen. Here it is with sample data.</p>
        </div>
        <DashboardPreview />
      </section>

      {/* FINAL CALL */}
      <section className="lsection lfinal" data-reveal>
        <h2>
          Ready to see <span>every millisecond?</span>
        </h2>
        <div className="lhero-ctas">
          <a href="#analyze" className="lcta-primary">
            Analyze Your Website <ArrowRight size={16} />
          </a>
          <Link to="/signup" className="lcta-secondary">
            Create a free account
          </Link>
        </div>
      </section>

      <footer className="lfooter">
        <div className="brand">
          <div className="brand-mark">
            <BrandMark size={18} />
          </div>
          <div className="brand-name">PerfScope</div>
        </div>
        <p>Built on Lighthouse, PageSpeed Insights and the Chrome UX Report.</p>
        <div>
          <Link to="/login">Log in</Link>
          <Link to="/signup">Sign up</Link>
        </div>
      </footer>
    </div>
  );
}
