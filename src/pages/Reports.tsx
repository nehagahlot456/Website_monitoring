import { Link } from "react-router-dom";
import { ArrowRight, FileText, LoaderCircle, Monitor, Plus, Smartphone } from "lucide-react";
import { hostOf, reportPath, useHistory } from "../lib/history";
import { rateScore, scoreLabel } from "../lib/metrics";

/** Every saved analysis, newest first. */
export default function Reports() {
  const { entries, loaded } = useHistory();

  return (
    <div className="content">
      <section className="card overview-hero">
        <div className="hero-icon">
          <FileText size={22} />
        </div>
        <div className="hero-text">
          <h1>Reports</h1>
          <p>Every analysis you run is saved here. Open one to see its full dashboard.</p>
        </div>
        <Link to="/" className="primary-button hero-analyze">
          <Plus size={15} /> New Analysis
        </Link>
      </section>

      <section className="card reports-card">
        {!loaded ? (
          <div className="state-screen">
            <LoaderCircle className="spin" size={28} />
          </div>
        ) : entries.length === 0 ? (
          <div className="state-screen">
            <h2>No reports yet</h2>
            <p>Analyze a website and its report will be saved here.</p>
            <Link to="/" className="primary-button">
              Analyze a website <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <table className="reports-table">
            <thead>
              <tr>
                <th>Website</th>
                <th>Device</th>
                <th>Score</th>
                <th>Scanned</th>
                <th aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const rating = rateScore(entry.score);
                return (
                  <tr key={entry.id}>
                    <td>
                      <Link to={reportPath(entry.id)} className="report-site">
                        <strong>{hostOf(entry.url)}</strong>
                        <span>{entry.url}</span>
                      </Link>
                    </td>
                    <td>
                      <span className="device-label">
                        {entry.strategy === "desktop" ? <Monitor size={14} /> : <Smartphone size={14} />}
                        {entry.strategy === "desktop" ? "Desktop" : "Mobile"}
                      </span>
                    </td>
                    <td>
                      <span className={`score-badge ${rating}`}>{entry.score}</span>
                      <span className={`score-word ${rating}`}>{scoreLabel(entry.score)}</span>
                    </td>
                    <td className="muted">{new Date(entry.createdAt).toLocaleString()}</td>
                    <td>
                      <Link to={reportPath(entry.id)} className="card-link">
                        Open <ArrowRight size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
