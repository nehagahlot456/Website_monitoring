import { Braces, Database, Server, Timer } from "lucide-react";
import { formatSize } from "../../lib/metrics";
import { ownerOf, statusText } from "../../lib/network";
import type { NetworkRequest, PerformanceResult } from "../../types/performance";

// Lighthouse's "Reduce initial server response time" audit flags anything over this.
const SERVER_FLAG_MS = 600;
const API_TYPES = new Set(["Fetch", "XHR"]);

function formatMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

const duration = (r: NetworkRequest) => Math.max(0, r.end - r.start);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function RequestRow({ request, longest }: { request: NetworkRequest; longest: number }) {
  const ms = duration(request);
  const status = statusText(request.status);
  return (
    <li className={request.status === 0 || request.status >= 400 ? "failed" : ""}>
      <span className="backend-req-name" title={request.url}>
        <b>{request.name}</b>
        <small>
          {ownerOf(request).name} · {status.label}
          {request.size > 0 && ` · ${formatSize(request.size)}`}
        </small>
      </span>
      <span className="backend-req-bar" aria-hidden="true">
        <i style={{ width: `${Math.max(3, (ms / longest) * 100)}%` }} />
      </span>
      <span className="backend-req-time">{formatMs(ms)}</span>
    </li>
  );
}

/**
 * The server side of the page, from what the test recorded: how fast the server answered (in the lab
 * and for real users), every API call the page made with its timing, and the slowest requests overall.
 * Database timing needs backend tracing, which isn't connected yet, and says so.
 */
export default function BackendCard({ result }: { result: PerformanceResult }) {
  const network = result.network ?? [];
  const apiCalls = network.filter((r) => API_TYPES.has(r.type));
  const slowestApi = [...apiCalls].sort((a, b) => duration(b) - duration(a)).slice(0, 5);
  const slowest = [...network].sort((a, b) => duration(b) - duration(a)).slice(0, 5);
  const longest = Math.max(1, ...slowest.map(duration), ...slowestApi.map(duration));

  const labTtfb = result.metrics.ttfb;
  const fieldTtfb = result.fieldData?.status === "ok" ? result.fieldData.data.metrics.ttfb : undefined;

  return (
    <section className="card backend-card" id="backend">
      <div className="card-header">
        <div>
          <h3>API &amp; Backend</h3>
          <p className="card-subtitle">How the server and the page's API calls performed in this test.</p>
        </div>
      </div>

      <div className="backend-stats">
        <div className={`backend-stat ${labTtfb != null && labTtfb > SERVER_FLAG_MS ? "warn" : ""}`}>
          <span className="backend-stat-icon">
            <Server size={16} />
          </span>
          <small>Server response (lab)</small>
          <b>{labTtfb != null ? formatMs(labTtfb) : "—"}</b>
          <em>{labTtfb == null ? "Not reported" : labTtfb > SERVER_FLAG_MS ? `Over Lighthouse's ${SERVER_FLAG_MS} ms flag` : "Under Lighthouse's 600 ms flag"}</em>
        </div>
        <div className={`backend-stat ${fieldTtfb ? fieldTtfb.rating : ""}`}>
          <span className="backend-stat-icon">
            <Timer size={16} />
          </span>
          <small>Time to First Byte (real users)</small>
          <b>{fieldTtfb ? formatMs(fieldTtfb.p75) : "—"}</b>
          <em>{fieldTtfb ? "75th percentile, last 28 days" : "Google has no real-user data for this page"}</em>
        </div>
        <div className="backend-stat">
          <span className="backend-stat-icon">
            <Braces size={16} />
          </span>
          <small>API calls</small>
          <b>{network.length ? apiCalls.length : "—"}</b>
          <em>{apiCalls.length ? `Median ${formatMs(median(apiCalls.map(duration)))}` : network.length ? "This page made none" : "Not recorded in this report"}</em>
        </div>
        <div className="backend-stat soon">
          <span className="backend-stat-icon">
            <Database size={16} />
          </span>
          <small>Database query time</small>
          <b>—</b>
          <em>Needs backend tracing (coming soon)</em>
        </div>
      </div>

      {network.length > 0 ? (
        <div className="backend-lists">
          <div>
            <h4>Slowest API calls</h4>
            {slowestApi.length ? (
              <ol className="backend-reqs">
                {slowestApi.map((r, i) => (
                  <RequestRow key={`${r.url}-${i}`} request={r} longest={longest} />
                ))}
              </ol>
            ) : (
              <p className="muted-note">This page didn't make any fetch or XHR calls while loading.</p>
            )}
          </div>
          <div>
            <h4>Slowest requests overall</h4>
            <ol className="backend-reqs">
              {slowest.map((r, i) => (
                <RequestRow key={`${r.url}-${i}`} request={r} longest={longest} />
              ))}
            </ol>
          </div>
        </div>
      ) : (
        <p className="muted-note">This report was saved before PerfScope recorded requests. Analyze the page again to see them.</p>
      )}

      <p className="muted-note">
        Request times come from the test browser's fast connection, start to finish. Real-user numbers are from the Chrome
        UX Report.
      </p>
    </section>
  );
}
