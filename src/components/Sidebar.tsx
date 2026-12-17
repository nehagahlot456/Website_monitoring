import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  FileText,
  Gauge,
  LayoutDashboard,
  Layers,
  LineChart,
  Network,
  Plus,
  Server,
  Smartphone,
  Wrench,
} from "lucide-react";
import { hostOf, reportPath, useHistory } from "../lib/history";
import { rateScore } from "../lib/metrics";

// Sections of the report dashboard (ids of the cards in Results.tsx), linked from the sidebar.
const SECTIONS = [
  { id: "vitals", label: "Core Web Vitals", icon: Activity },
  { id: "page-speed", label: "Page Speed", icon: Gauge },
  { id: "load-performance", label: "Page Load", icon: LineChart },
  { id: "findings", label: "What to Fix", icon: Wrench },
  { id: "network", label: "Network", icon: Network },
  { id: "backend", label: "API & Backend", icon: Server },
  { id: "mobile", label: "Mobile", icon: Smartphone },
  { id: "resources", label: "Resources", icon: Layers },
];

/** PerfScope's mark: a gauge needle inside a scope ring. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" strokeDasharray="40 14" strokeLinecap="round" transform="rotate(135 12 12)" />
      <path d="M12 12 L16.6 7.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

/** A small ring showing a real saved score. */
function ScoreRing({ score }: { score: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" className={`score-ring ${rateScore(score)}`} aria-hidden="true">
      <circle cx="22" cy="22" r={r} className="score-ring-track" />
      <circle
        cx="22"
        cy="22"
        r={r}
        className="score-ring-fill"
        strokeDasharray={`${(c * score) / 100} ${c}`}
        transform="rotate(-90 22 22)"
      />
      <text x="22" y="26.5" textAnchor="middle">
        {score}
      </text>
    </svg>
  );
}

export default function Sidebar() {
  const { entries } = useHistory();
  const location = useLocation();
  const latest = entries[0];

  // Section links point into the report on screen, or the most recent one from anywhere else.
  const onReport = location.pathname.match(/^\/reports\/(\d+)$/);
  const reportId = onReport ? Number(onReport[1]) : latest?.id;
  const inReport = reportId !== undefined && location.pathname === reportPath(reportId);
  const hash = location.hash.slice(1);

  return (
    <aside className="sidebar">
      <Link to="/" className="brand">
        <div className="brand-mark">
          <BrandMark />
        </div>
        <div>
          <div className="brand-name">PerfScope</div>
          <div className="brand-subtitle">Performance Intelligence</div>
        </div>
      </Link>

      <nav className="navigation" aria-label="Main">
        <span className="nav-heading">Workspace</span>
        <NavLink to="/" end viewTransition className="nav-item">
          <Plus size={17} /> New Analysis
        </NavLink>
        <NavLink to="/reports" end viewTransition className="nav-item">
          <FileText size={17} /> Reports
          {entries.length > 0 && <span className="nav-count">{entries.length}</span>}
        </NavLink>

        <span className="nav-heading">{inReport ? "This report" : "Latest report"}</span>
        {reportId !== undefined ? (
          <>
            <Link to={reportPath(reportId)} viewTransition className={`nav-item ${inReport && !hash ? "active" : ""}`}>
              <LayoutDashboard size={17} /> Overview
            </Link>
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <Link
                key={id}
                to={reportPath(reportId, id)}
                className={`nav-item ${inReport && hash === id ? "active" : ""}`}
              >
                <Icon size={17} /> {label}
              </Link>
            ))}
          </>
        ) : (
          <span className="nav-item disabled" title="Run your first analysis to see a report">
            <LayoutDashboard size={17} /> No reports yet
          </span>
        )}
      </nav>

      {latest ? (
        <Link to={reportPath(latest.id)} viewTransition className="latest-card">
          <ScoreRing score={latest.score} />
          <span>
            <small>Last scan · {latest.strategy}</small>
            <strong>{hostOf(latest.url)}</strong>
            <em>
              {new Date(latest.createdAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </em>
          </span>
          <ArrowRight size={15} className="latest-arrow" />
        </Link>
      ) : (
        <Link to="/" className="latest-card empty">
          <span className="latest-empty-icon">
            <BrandMark size={20} />
          </span>
          <span>
            <strong>Run your first scan</strong>
            <em>Paste any website address to start</em>
          </span>
          <ArrowRight size={15} className="latest-arrow" />
        </Link>
      )}
    </aside>
  );
}
