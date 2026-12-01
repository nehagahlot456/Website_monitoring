import { useState } from "react";
import { useIsDeveloper } from "../../lib/auth";
import { resourceColor } from "../../lib/colors";
import { formatSize } from "../../lib/metrics";
import {
  consoleErrorText,
  errorOwner,
  groupByOwner,
  isFailed,
  ownerOf,
  statusText,
  typeLabel,
  type Owner,
} from "../../lib/network";
import type { ConsoleError, NetworkRequest, PerformanceResult } from "../../types/performance";

interface Props {
  result: PerformanceResult;
}

type Tab = "owners" | "problems" | "files";

// Big pages make hundreds of requests; the first ones are what shape the load, so the list
// starts short and the rest are one click away.
const FIRST_ROWS = 30;
const FIRST_OWNERS = 8;

function formatTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export default function NetworkCard({ result }: Props) {
  const [tab, setTab] = useState<Tab>("owners");
  const requests = result.network;

  if (!requests) {
    return (
      <section className="card network-card" id="network">
        <div className="card-header">
          <h3>What the Page Downloaded</h3>
        </div>
        <div className="chart-empty">
          <p>Download details weren't collected for this older report. Analyze the page again to see them.</p>
        </div>
      </section>
    );
  }

  const failed = requests.filter(isFailed);
  const totalSize = requests.reduce((sum, r) => sum + r.size, 0);
  const otherDomains = requests.filter((r) => r.thirdParty).length;
  const consoleErrors = result.consoleErrors;
  const problems = failed.length + (consoleErrors?.length ?? 0);

  return (
    <section className="card network-card" id="network">
      <div className="card-header">
        <div>
          <h3>What the Page Downloaded</h3>
          <p className="card-subtitle">Every file the page needed while it loaded, recorded in the real test.</p>
        </div>
      </div>

      <div className="net-stats">
        <Stat value={requests.length.toLocaleString()} label="files downloaded" />
        <Stat value={formatSize(totalSize)} label="total size" />
        <Stat
          value={`${requests.length ? Math.round((otherDomains / requests.length) * 100) : 0}%`}
          label={`from other domains (${otherDomains.toLocaleString()} files)`}
        />
        <Stat value={consoleErrors ? String(problems) : `${failed.length}+`} label="problems found" bad={problems > 0} />
      </div>

      <div className="tabs" role="tablist">
        <TabButton active={tab === "owners"} onClick={() => setTab("owners")}>
          Who sent the files
        </TabButton>
        <TabButton active={tab === "problems"} onClick={() => setTab("problems")} alert={problems > 0}>
          Problems ({consoleErrors ? problems : `${failed.length}+`})
        </TabButton>
        <TabButton active={tab === "files"} onClick={() => setTab("files")}>
          All files ({requests.length})
        </TabButton>
      </div>

      {tab === "owners" && <OwnersView requests={requests} totalSize={totalSize} />}
      {tab === "problems" && <ProblemsView failed={failed} consoleErrors={consoleErrors} requests={requests} />}
      {tab === "files" && <FilesView requests={requests} />}
    </section>
  );
}

function Stat({ value, label, bad }: { value: string; label: string; bad?: boolean }) {
  return (
    <div className={`net-stat${bad ? " bad" : ""}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function TabButton(props: { active: boolean; alert?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={props.active}
      className={`${props.active ? "active" : ""}${props.alert ? " has-alert" : ""}`}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function OwnerBadge({ owner }: { owner: Owner }) {
  return <span className={`owner-badge ${owner.kind}`}>{owner.role}</span>;
}

/** Requests grouped by who sent them: the site itself, each recognized company, unknown domains. */
function OwnersView({ requests, totalSize }: { requests: NetworkRequest[]; totalSize: number }) {
  const [showAll, setShowAll] = useState(false);
  const groups = groupByOwner(requests);
  return (
    <>
      <ul className="owner-list">
        {(showAll ? groups : groups.slice(0, FIRST_OWNERS)).map((g) => {
          const share = totalSize > 0 ? (g.size / totalSize) * 100 : 0;
          return (
            <li key={g.owner.key}>
              <div className="owner-main">
                <div className="owner-name">
                  <strong>{g.owner.name}</strong>
                  <OwnerBadge owner={g.owner} />
                  {g.failed > 0 && <span className="owner-failed">{g.failed} failed</span>}
                </div>
                <small>
                  {g.types.slice(0, 3).join(" · ")}
                  {g.types.length > 3 && " · …"}
                </small>
              </div>
              <div className="owner-numbers">
                <strong>{plural(g.requests, "file")}</strong>
                <small>
                  {formatSize(g.size)} · {Math.round(share)}% of size
                </small>
              </div>
              <div className="owner-share" aria-hidden="true">
                <i style={{ width: `${Math.max(share, 1)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      {groups.length > FIRST_OWNERS && (
        <button type="button" className="waterfall-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${groups.length} senders`}
        </button>
      )}
      <p className="muted-note">
        Companies are identified by Lighthouse from a public list of known services. "Owner not identified" means the
        domain isn't on that list. It may still belong to the website itself (for example its own file server).
      </p>
    </>
  );
}

function ProblemsView(props: { failed: NetworkRequest[]; consoleErrors: ConsoleError[] | undefined; requests: NetworkRequest[] }) {
  const { failed, consoleErrors, requests } = props;
  return (
    <div className="problems">
      <h4>Files that failed to download ({failed.length})</h4>
      {failed.length === 0 ? (
        <p className="problem-none">Every file downloaded successfully.</p>
      ) : (
        <ul className="problem-list">
          {failed.map((r, i) => {
            const owner = ownerOf(r);
            const status = statusText(r.status);
            return (
              <li key={i}>
                <div className="problem-head">
                  <strong>{status.label}</strong>
                  <span>
                    {typeLabel(r.type)} from {owner.name}
                  </span>
                  <OwnerBadge owner={owner} />
                </div>
                <p>{status.meaning}</p>
                <small title={r.url}>{r.url}</small>
              </li>
            );
          })}
        </ul>
      )}

      <h4>Errors in the page's code ({consoleErrors ? consoleErrors.length : "not collected"})</h4>
      {!consoleErrors ? (
        <p className="problem-none">Code errors weren't collected for this older report. Analyze the page again to see them.</p>
      ) : consoleErrors.length === 0 ? (
        <p className="problem-none">No errors appeared in the browser console while the page loaded.</p>
      ) : (
        <ul className="problem-list">
          {consoleErrors.map((e, i) => {
            const kind = consoleErrorText(e);
            const owner = errorOwner(e, requests);
            return (
              <li key={i}>
                <div className="problem-head">
                  <strong>{kind.label}</strong>
                  {owner && <span>in code from {owner.name}</span>}
                  {owner && <OwnerBadge owner={owner} />}
                </div>
                <p>{kind.meaning}</p>
                <code>{e.message}</code>
                {e.url && <small title={e.url}>{e.url}</small>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Every request in the order it started, with a bar showing when it downloaded. */
function FilesView({ requests }: { requests: NetworkRequest[] }) {
  const [showAll, setShowAll] = useState(false);
  // Developers see each file's full address and HTTP status code, not just the friendly name.
  const developer = useIsDeveloper();
  const rows = showAll ? requests : requests.slice(0, FIRST_ROWS);
  // Every bar is drawn against the same timeline: 0 to the moment the last request finished.
  const timelineEnd = Math.max(1, ...requests.map((r) => r.end));

  return (
    <>
      <p className="files-intro">
        In the order the page asked for them. Each bar shows when the file started and finished downloading.
      </p>
      <div className="waterfall" role="table" aria-label="Files the page downloaded">
        <div className="waterfall-row waterfall-head" role="row">
          <span role="columnheader">What and from whom</span>
          <span role="columnheader">Result</span>
          <span role="columnheader">Size</span>
          <span role="columnheader" className="waterfall-axis">
            <span>0</span>
            <span>{formatTime(timelineEnd / 2)}</span>
            <span>{formatTime(timelineEnd)}</span>
          </span>
        </div>
        {rows.map((r, i) => {
          const owner = ownerOf(r);
          const status = statusText(r.status);
          return (
            <div className={`waterfall-row${isFailed(r) ? " failed" : ""}`} role="row" key={`${r.start}-${i}`}>
              <span className="waterfall-name" role="cell">
                <strong>
                  {typeLabel(r.type)} <span className="from">from {owner.name}</span>
                </strong>
                {developer ? (
                  <code className="dev-url" title={r.url}>
                    {r.url}
                  </code>
                ) : (
                  <small title={r.url}>{r.name}</small>
                )}
              </span>
              <span role="cell" className="waterfall-status" title={status.meaning}>
                {status.label}
                {developer && r.status > 0 && <code className="dev-status">HTTP {r.status}</code>}
              </span>
              <span role="cell">{formatSize(r.size)}</span>
              <span
                role="cell"
                className="waterfall-track"
                title={`Started at ${formatTime(r.start)}, finished at ${formatTime(r.end)}`}
              >
                <i
                  style={{
                    left: `${(r.start / timelineEnd) * 100}%`,
                    // A minimum width, so very quick requests are still visible.
                    width: `max(3px, ${((r.end - r.start) / timelineEnd) * 100}%)`,
                    background: isFailed(r) ? "var(--poor)" : resourceColor(r.type, 0),
                  }}
                />
              </span>
            </div>
          );
        })}
      </div>

      {requests.length > FIRST_ROWS && (
        <button type="button" className="waterfall-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${requests.length} files`}
        </button>
      )}

      <p className="muted-note">
        These times come from the test browser's fast connection. Lighthouse then simulates a slower network to calculate
        FCP and LCP above, which is why those are longer.
      </p>
    </>
  );
}
