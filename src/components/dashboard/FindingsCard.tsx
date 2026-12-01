import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useIsDeveloper } from "../../lib/auth";
import { isCodeName, ownerOf, shortFileName, typeLabel, type Owner } from "../../lib/network";
import type { Evidence, Finding, Impact, NetworkRequest } from "../../types/performance";

interface Props {
  findings: Finding[];
  /** The page's requests, to say who owns each file in the evidence */
  network?: NetworkRequest[];
}

const IMPACT_LABEL: Record<Impact, string> = { High: "High impact", Medium: "Medium impact", Low: "Low impact" };

function fileName(url: string): string {
  try {
    const { pathname, hostname } = new URL(url);
    const last = pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : hostname;
  } catch {
    return url;
  }
}

/** The page's own request for an evidence file: same URL, else another file from the same server. */
function requestFor(url: string | undefined, network: NetworkRequest[] | undefined): NetworkRequest | null {
  if (!url || !network) return null;
  const exact = network.find((r) => r.url === url);
  if (exact) return exact;
  try {
    const host = new URL(url).hostname;
    return network.find((r) => r.host === host) ?? null;
  } catch {
    return null;
  }
}

/** Lighthouse's estimate in words: "about 2.7 s less blocking (TBT)". */
function savingsText(f: Finding): string | null {
  if (f.savingsMs) {
    const time = f.savingsMs >= 1000 ? `${(f.savingsMs / 1000).toFixed(1)} s` : `${f.savingsMs} ms`;
    const metric = f.affects.filter((m) => m !== "CLS").join(", ");
    return `Could save about ${time}${metric ? ` on ${metric}` : ""}`;
  }
  if (f.savingsCls) return `Could lower CLS by ${f.savingsCls}`;
  // Lighthouse's own "Est savings of 317 KiB" (download size, no time estimate) in plain words.
  // (\s, because Lighthouse puts a non-breaking space before the unit.)
  const bytes = /^Est savings of ([\d,.]+)\sKiB$/.exec(f.summary ?? "");
  if (bytes) return `Could save ${bytes[1]} KB of downloads`;
  return null;
}

export default function FindingsCard({ findings, network }: Props) {
  // The most serious finding starts open, so the proof is visible without a click.
  const [open, setOpen] = useState<string | null>(findings[0]?.id ?? null);
  const developer = useIsDeveloper();
  const count = (impact: Impact) => findings.filter((f) => f.impact === impact).length;

  return (
    <section className="card findings-card" id="findings">
      <div className="card-header">
        <div>
          <h3>What to Fix</h3>
          <p className="card-subtitle">Problems found in this test, most serious first, each with the proof.</p>
        </div>
        {findings.length > 0 && (
          <div className="findings-counts">
            {(["High", "Medium", "Low"] as const).map((impact) =>
              count(impact) > 0 ? (
                <span key={impact} className={`impact-badge ${impact.toLowerCase()}`}>
                  {count(impact)} {impact.toLowerCase()}
                </span>
              ) : null,
            )}
          </div>
        )}
      </div>

      {findings.length === 0 ? (
        <div className="chart-empty">
          <p>Lighthouse found no problems on this page. 🎉</p>
        </div>
      ) : (
        <ul className="finding-list">
          {findings.map((f) => {
            const isOpen = open === f.id;
            const savings = savingsText(f);
            return (
              <li key={f.id} className={`impact-${f.impact.toLowerCase()}${isOpen ? " open" : ""}`}>
                <button type="button" className="finding-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.id)}>
                  <span className={`impact-badge ${f.impact.toLowerCase()}`}>{IMPACT_LABEL[f.impact]}</span>
                  <span className="finding-title">
                    <strong>{f.title}</strong>
                    {(savings || f.summary) && <small>{savings ?? f.summary}</small>}
                  </span>
                  <ChevronDown size={16} className="finding-chevron" />
                </button>

                {isOpen && (
                  <div className="finding-body">
                    <div className="finding-text">
                      <div>
                        <h5>What's wrong</h5>
                        <p>{f.problem}</p>
                      </div>
                      {f.fix && (
                        <div>
                          <h5>How to fix it</h5>
                          <p>{f.fix}</p>
                        </div>
                      )}
                    </div>

                    <h5>Proof from this test</h5>
                    <CausedBy evidence={f.evidence} network={network} />
                    {f.evidence.length === 0 ? (
                      <p className="finding-none">Lighthouse didn't list specific files for this problem.</p>
                    ) : (
                      <ul className="evidence-list">
                        {f.evidence.map((e, i) => (
                          <EvidenceRow key={i} evidence={e} request={requestFor(e.url, network)} developer={developer} />
                        ))}
                      </ul>
                    )}
                    {f.evidenceTotal > f.evidence.length && (
                      <p className="finding-more">
                        + {f.evidenceTotal - f.evidence.length} more listed in the Lighthouse report.
                      </p>
                    )}
                    <p className="finding-source">
                      Called "{f.lighthouseTitle}" in Lighthouse and PageSpeed Insights.
                      {developer && (
                        <>
                          {" "}
                          Audit ID: <code>{f.id}</code>
                        </>
                      )}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="muted-note">
        Impact and "could save" are Lighthouse's own estimates of how much fixing each problem would improve the metrics.
        The proof is exactly what the test recorded.
      </p>
    </section>
  );
}

/**
 * One item of proof, written as "what it is, and who sent it" first ("JavaScript code from
 * google.com"), with the file's own name small underneath, since many files have no readable name.
 */
function EvidenceRow({
  evidence: e,
  request,
  developer,
}: {
  evidence: Evidence;
  request: NetworkRequest | null;
  /** Shows the file's full address instead of its short name */
  developer: boolean;
}) {
  const owner: Owner | null = request ? ownerOf(request) : null;
  const sameFile = request !== null && request.url === e.url;

  let headline: string;
  let detail: string | null = null;
  if (e.kind === "file" && e.url) {
    const name = fileName(e.url);
    const kind = sameFile ? typeLabel(request.type) : "File";
    headline = owner ? `${kind} from ${owner.name}` : `${kind} from ${hostOf(e.url)}`;
    if (developer) detail = e.url;
    else detail = isCodeName(name) ? `File with no readable name (${shortFileName(name)})` : `File: ${name}`;
  } else if (e.kind === "element") {
    headline = "Part of the page";
    detail = `"${e.label}"`;
  } else if (e.kind === "check") {
    headline = `✗ ${e.label}`;
  } else {
    headline = e.label;
  }

  return (
    <li className={`evidence-${e.kind}`}>
      <div className="evidence-what">
        <div className="evidence-headline">
          <strong>{headline}</strong>
          {owner && <span className={`owner-badge ${owner.kind}`}>{owner.role}</span>}
        </div>
        {detail &&
          (developer && e.kind === "file" ? (
            <code className="dev-url" title={detail}>
              {detail}
            </code>
          ) : (
            <small title={e.url ?? e.label}>{detail}</small>
          ))}
      </div>
      {e.values.length > 0 && (
        <div className="evidence-values">
          {e.values.map((v) => (
            <span key={v.label}>
              {v.label} <b>{v.text}</b>
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

/** One line saying who's behind the files in the proof: "Caused by: 4 files from www.google.com (this website)". */
function CausedBy({ evidence, network }: { evidence: Evidence[]; network?: NetworkRequest[] }) {
  const counts = new Map<string, { owner: Owner; files: number }>();
  for (const e of evidence) {
    const request = e.kind === "file" ? requestFor(e.url, network) : null;
    if (!request) continue;
    const owner = ownerOf(request);
    const c = counts.get(owner.key) ?? { owner, files: 0 };
    c.files++;
    counts.set(owner.key, c);
  }
  if (counts.size === 0) return null;
  const parts = [...counts.values()]
    .sort((a, b) => b.files - a.files)
    .map(({ owner, files }) => `${files} file${files === 1 ? "" : "s"} from ${owner.name} (${owner.role.toLowerCase()})`);
  return (
    <p className="caused-by">
      <b>Caused by:</b> {parts.slice(0, 3).join(", ")}
      {parts.length > 3 && `, and ${parts.length - 3} more`}
    </p>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
