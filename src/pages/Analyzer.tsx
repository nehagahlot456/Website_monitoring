import { useLocation, useNavigate } from "react-router-dom";
import { Activity, FileText, Gauge, Layers } from "lucide-react";
import AnalyzeBanner from "../components/AnalyzeBanner";
import { resultsPath } from "../lib/history";

const FEATURES = [
  {
    icon: Gauge,
    title: "Core Web Vitals",
    text: "LCP, TBT and CLS rated exactly as Lighthouse rates them.",
  },
  {
    icon: Activity,
    title: "Loading timeline",
    text: "See when the first byte, first paint and main content arrive.",
  },
  {
    icon: Layers,
    title: "Resource breakdown",
    text: "Find the heaviest images, scripts, styles and fonts.",
  },
  {
    icon: FileText,
    title: "Action plan",
    text: "Prioritized opportunities with their estimated impact.",
  },
];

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

      <div className="feature-grid">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <div className="card feature-item" key={title}>
            <div className="analyzer-icon feature-icon">
              <Icon size={18} />
            </div>
            <strong>{title}</strong>
            <span>{text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
