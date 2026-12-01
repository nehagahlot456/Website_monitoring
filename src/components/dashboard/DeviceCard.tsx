import { useState } from "react";
import { Link } from "react-router-dom";
import { Monitor, Smartphone } from "lucide-react";
import { formatMetric, rateMetric, vitalKeys } from "../../lib/metrics";
import type { ScanPoint, Strategy } from "../../types/performance";

interface Props {
  latest: Partial<Record<Strategy, ScanPoint>>;
  /** Link that runs a scan of this page on the given device */
  scanPath: (strategy: Strategy) => string;
}

type Tab = "load" | "score" | "vitals";

const TABS: { id: Tab; label: string }[] = [
  { id: "load", label: "Load Time" },
  { id: "score", label: "Page Speed" },
  { id: "vitals", label: "Core Web Vitals" },
];

const DEVICES: { id: Strategy; label: string; icon: typeof Monitor; color: string }[] = [
  { id: "desktop", label: "Desktop", icon: Monitor, color: "#2563eb" },
  { id: "mobile", label: "Mobile", icon: Smartphone, color: "#16a34a" },
];

/** Returns the bar's fill (0–1) and its label for one device on one tab. */
function measure(tab: Tab, scan: ScanPoint, maxLcp: number): [number, string] {
  if (tab === "score") return [scan.score / 100, `${scan.score}`];
  if (tab === "load") return [scan.metrics.lcp / maxLcp, formatMetric("lcp", scan.metrics.lcp)];
  const keys = vitalKeys(scan.metrics);
  const good = keys.filter((k) => rateMetric(k, scan.metrics[k], scan.strategy) === "good").length;
  return [good / keys.length, `${good}/${keys.length} good`];
}

export default function DeviceCard({ latest, scanPath }: Props) {
  const [tab, setTab] = useState<Tab>("load");
  const maxLcp = Math.max(1, ...DEVICES.map((d) => latest[d.id]?.metrics.lcp ?? 0)) * 1.15;

  return (
    <section className="card device-card" id="devices">
      <div className="card-header">
        <h3>Performance by Device</h3>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ul className="device-bars">
        {DEVICES.map(({ id, label, icon: Icon, color }) => {
          const scan = latest[id];
          const [fraction, text] = scan ? measure(tab, scan, maxLcp) : [0, ""];
          return (
            <li key={id}>
              <span className="device-name">
                <Icon size={15} /> {label}
              </span>
              {scan ? (
                <>
                  <span className="bar">
                    <span style={{ width: `${Math.max(3, fraction * 100)}%`, background: color }} />
                  </span>
                  <strong>{text}</strong>
                </>
              ) : (
                <Link to={scanPath(id)} className="card-link device-missing">
                  Not scanned yet — run a {label.toLowerCase()} scan
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted-note">
        {tab === "load"
          ? "Largest Contentful Paint of the latest scan on each device (lower is better)."
          : tab === "score"
            ? "Lighthouse performance score of the latest scan on each device."
            : "How many of the three Core Web Vitals are rated good."}
      </p>
    </section>
  );
}
