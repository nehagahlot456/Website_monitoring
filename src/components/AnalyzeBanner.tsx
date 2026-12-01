import { useState, type CSSProperties, type ReactNode, type SubmitEvent } from "react";
import { CircleCheck, FileBarChart, Globe, Monitor, RefreshCw, Search, Smartphone, Sparkles } from "lucide-react";
import { describeUrlProblem, normalizeUrl } from "../lib/analyze";
import { useMagnetic } from "../lib/useMagnetic";
import ScanStage from "./scene/ScanStage";

// The hero's headline, line by line; each word rises out of a blur in turn.
const HEADLINE = [["Make", "every", "page"], ["feel", "instant."]];

function RevealHeadline() {
  let i = 0;
  return (
    <h1 className="reveal-headline" aria-label={HEADLINE.map((l) => l.join(" ")).join(" ")}>
      {HEADLINE.map((line, l) => (
        <span className="reveal-line" key={l} aria-hidden="true">
          {line.map((word) => (
            <span className="reveal-word" key={word} style={{ "--i": i++ } as CSSProperties}>
              {word}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
import type { Strategy } from "../types/performance";

interface Props {
  /** The URL of the report on screen; omitted on the New Analysis page */
  analyzedUrl?: string;
  /** When that report was scanned */
  analyzedAt?: string;
  /** Device to scan with; on a report this is the report's own device */
  initialStrategy?: Strategy;
  /** Prefills the field on the New Analysis page */
  initialUrl?: string;
  onAnalyze: (url: string, strategy: Strategy) => void;
  /** Extra line under the subtitle, e.g. the sample-report link */
  footer?: ReactNode;
  /** The big dark hero with the 3D film of a website being analyzed (the New Analysis page) */
  cinematic?: boolean;
}

function formatAnalyzedAt(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${date} • ${time}`;
}

const sameUrl = (a: string, b: string) => normalizeUrl(a) === normalizeUrl(b);

/**
 * The landscape banner with the URL card where analyses start. On a report the card shows that
 * report's URL, ready to re-analyze; editing the URL turns it into a fresh analysis.
 */
export default function AnalyzeBanner({
  analyzedUrl,
  analyzedAt,
  initialStrategy = "mobile",
  initialUrl = "",
  onAnalyze,
  footer,
  cinematic = false,
}: Props) {
  const [value, setValue] = useState(analyzedUrl ?? initialUrl);
  const [strategy, setStrategy] = useState<Strategy>(initialStrategy);
  const [error, setError] = useState<string | null>(null);
  const magnet = useMagnetic<HTMLButtonElement>();

  const isReanalyze = analyzedUrl !== undefined && sameUrl(value, analyzedUrl);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = normalizeUrl(value);
    if (!url) {
      setError(describeUrlProblem(value));
      return;
    }
    setError(null);
    onAnalyze(url, strategy);
  }

  return (
    <section className={`analyze-banner${cinematic ? " cinematic" : ""}`}>
      {cinematic && <ScanStage variant="full" focus={0.22} zoom={1.12} steps={false} className="banner-stage" />}
      <div className="banner-copy">
        {analyzedUrl !== undefined ? (
          // On a report, the banner is the report's cover: which website it is about.
          <>
            <span className="banner-badge">
              <FileBarChart size={13} /> Performance report
            </span>
            <h1 className="report-title">{hostname(analyzedUrl)}</h1>
            <p>
              Measured with Lighthouse, the same test as PageSpeed Insights. Change the address below to test another
              page.
            </p>
          </>
        ) : (
          <>
            <span className="banner-badge">
              <Sparkles size={13} /> Real Lighthouse tests · Core Web Vitals
            </span>
            <RevealHeadline />
            <p>
              Test any public website the way Google does, see exactly what slows it down, and get a clear list of what
              to fix.
            </p>
          </>
        )}
        {footer && <div className="banner-footer">{footer}</div>}
      </div>

      <form className={`banner-card${cinematic ? " signal-ring" : ""}`} onSubmit={handleSubmit} noValidate>
        <div className={`banner-url ${error ? "invalid" : ""}`}>
          <Globe size={19} />
          <input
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
            autoFocus={analyzedUrl === undefined}
          />
          {isReanalyze && (
            <span className="analyzed-badge">
              <CircleCheck size={13} /> Analyzed
            </span>
          )}
        </div>

        <div className="banner-card-footer">
          {analyzedUrl !== undefined && analyzedAt && isReanalyze ? (
            <span className="banner-meta">Last analyzed: {formatAnalyzedAt(analyzedAt)}</span>
          ) : (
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
          )}
          <button type="submit" className="banner-button" ref={magnet}>
            {isReanalyze ? <RefreshCw size={15} /> : <Search size={15} />}
            {isReanalyze ? "Re-analyze" : "Analyze"}
          </button>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
