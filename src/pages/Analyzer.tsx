import type { CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Activity, Check, FileText, Layers, Network } from "lucide-react";
import AnalyzeBanner from "../components/AnalyzeBanner";
import { resultsPath } from "../lib/history";

/* Small animated pictures of what each part of a report shows. Shapes only: no numbers, since
   nothing has been measured yet. */

function VitalsVisual() {
  const rings = [
    { name: "LCP", fill: 0.82, tone: "good" },
    { name: "INP", fill: 0.64, tone: "warning" },
    { name: "CLS", fill: 0.9, tone: "good" },
  ];
  const c = 2 * Math.PI * 26;
  return (
    <div className="viz-vitals">
      {rings.map((r, i) => (
        <div key={r.name} className="viz-ring">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="26" className="viz-ring-track" />
            <circle
              cx="32"
              cy="32"
              r="26"
              className={`viz-ring-fill ${r.tone}`}
              strokeDasharray={`${c * r.fill} ${c}`}
              style={{ "--len": c, "--i": i } as CSSProperties}
              transform="rotate(-90 32 32)"
            />
          </svg>
          <span>{r.name}</span>
        </div>
      ))}
    </div>
  );
}

function WaterfallVisual() {
  const rows = [
    [0, 30, "html"],
    [14, 34, "css"],
    [20, 52, "js"],
    [34, 26, "font"],
    [40, 46, "image"],
    [58, 30, "other"],
  ] as const;
  return (
    <div className="viz-waterfall" aria-hidden="true">
      {rows.map(([start, width, type], i) => (
        <span key={i} className={`viz-bar ${type}`} style={{ "--start": `${start}%`, "--w": `${width}%`, "--i": i } as CSSProperties} />
      ))}
      <i className="viz-marker" />
    </div>
  );
}

function ResourcesVisual() {
  const parts = [
    ["js", 0.42],
    ["image", 0.3],
    ["css", 0.14],
    ["font", 0.14],
  ] as const;
  const c = 2 * Math.PI * 22;
  let offset = 0;
  return (
    <svg className="viz-donut" viewBox="0 0 64 64" aria-hidden="true">
      {parts.map(([type, share], i) => {
        const el = (
          <circle
            key={type}
            cx="32"
            cy="32"
            r="22"
            className={`viz-donut-part ${type}`}
            strokeDasharray={`${c * share - 2} ${c}`}
            strokeDashoffset={-offset}
            style={{ "--i": i } as CSSProperties}
            transform="rotate(-90 32 32)"
          />
        );
        offset += c * share;
        return el;
      })}
    </svg>
  );
}

function FixListVisual() {
  return (
    <ul className="viz-fixes" aria-hidden="true">
      {["High", "Medium", "Low"].map((impact, i) => (
        <li key={impact} style={{ "--i": i } as CSSProperties}>
          <span className="viz-check">
            <Check size={11} strokeWidth={3} />
          </span>
          <span className={`viz-impact ${impact.toLowerCase()}`}>{impact}</span>
          <i />
        </li>
      ))}
    </ul>
  );
}

const TILES = [
  {
    icon: Activity,
    title: "Core Web Vitals",
    text: "LCP, INP and CLS rated exactly as Google rates them, with real-user data when Google has it.",
    visual: <VitalsVisual />,
    wide: true,
  },
  {
    icon: Network,
    title: "Every request",
    text: "Each file the page downloaded, who sent it, and when.",
    visual: <WaterfallVisual />,
  },
  {
    icon: Layers,
    title: "Page weight",
    text: "Find the heaviest scripts, images, styles and fonts.",
    visual: <ResourcesVisual />,
  },
  {
    icon: FileText,
    title: "What to fix",
    text: "Problems ranked by impact, each with the proof from your test and how to fix it.",
    visual: <FixListVisual />,
    wide: true,
  },
];

// Where PerfScope's numbers come from (shown as a slow scrolling strip).
const SOURCES = ["Lighthouse 13", "PageSpeed Insights", "Chrome UX Report", "Core Web Vitals", "Real Chrome browser", "Network waterfall"];

export default function Analyzer() {
  const navigate = useNavigate();
  // "Change" on a report comes here with that report's URL pre-filled.
  const initialUrl = (useLocation().state as { url?: string } | null)?.url ?? "";

  return (
    <div className="content">
      <AnalyzeBanner
        cinematic
        initialUrl={initialUrl}
        onAnalyze={(url, strategy) => navigate(resultsPath(url, strategy))}
        footer={
          <>
            Not sure yet?{" "}
            <button type="button" className="link-button" onClick={() => navigate("/results?demo=1")}>
              View a sample report
            </button>
          </>
        }
      />

      <div className="sources-strip" aria-label={`Built on ${SOURCES.join(", ")}`}>
        <div className="sources-track" aria-hidden="true">
          {[...SOURCES, ...SOURCES].map((s, i) => (
            <span key={i}>
              <i /> {s}
            </span>
          ))}
        </div>
      </div>

      <section className="bento" aria-label="What a report shows">
        {TILES.map(({ icon: Icon, title, text, visual, wide }) => (
          <article key={title} className={`bento-tile${wide ? " wide" : ""}`}>
            <div className="bento-visual">{visual}</div>
            <div className="bento-text">
              <span className="bento-icon">
                <Icon size={16} />
              </span>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
