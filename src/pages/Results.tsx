import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Download, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import AnalyzeBanner from "../components/AnalyzeBanner";
import BackendCard from "../components/dashboard/BackendCard";
import ScanStage from "../components/scene/ScanStage";
import DeviceCard from "../components/dashboard/DeviceCard";
import FindingsCard from "../components/dashboard/FindingsCard";
import LoadPerformanceCard from "../components/dashboard/LoadPerformanceCard";
import MobileCard from "../components/dashboard/MobileCard";
import NetworkCard from "../components/dashboard/NetworkCard";
import OpportunitiesCard from "../components/dashboard/OpportunitiesCard";
import ResourceCard from "../components/dashboard/ResourceCard";
import ScoreCard from "../components/dashboard/ScoreCard";
import ScoreComparisonCard from "../components/dashboard/ScoreComparisonCard";
import TestConditions from "../components/dashboard/TestConditions";
import VitalsCard from "../components/dashboard/VitalsCard";
import {
  AnalyzeError,
  AuthRequiredError,
  analyzeUrl,
  demoResult,
  fetchReport,
  fetchReportContext,
  normalizeUrl,
} from "../lib/analyze";
import { useAuth, useIsDeveloper } from "../lib/auth";
import { reloadHistory, reportPath, resultsPath } from "../lib/history";
import type { PerformanceResult, ReportContext, ScanPoint, Strategy } from "../types/performance";

type State =
  | { status: "loading" }
  | { status: "error"; message: string; title?: string; suggestion?: string }
  | { status: "done"; result: PerformanceResult };

function toScanPoint(result: PerformanceResult, fallbackStrategy: Strategy): ScanPoint {
  return {
    id: result.id ?? 0,
    createdAt: result.fetchedAt ?? new Date().toISOString(),
    strategy: result.strategy ?? fallbackStrategy,
    score: result.score,
    metrics: result.metrics,
  };
}

/**
 * Serves three routes:
 * - `/results?url=…&strategy=…` scans the page, saves it, then moves to its `/reports/:id` URL
 *   (so refreshing shows the saved report instead of scanning again);
 * - `/reports/:id` shows a saved report from the database;
 * - `/results?demo=1` shows sample data.
 */
export default function Results() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { clearUser } = useAuth();
  const developer = useIsDeveloper();

  const routeId = useParams().id;
  const reportId = routeId !== undefined && /^\d+$/.test(routeId) ? Number(routeId) : null;
  const isReport = routeId !== undefined;
  const isDemo = !isReport && params.get("demo") === "1";
  const url = isReport ? null : normalizeUrl(params.get("url") ?? "");
  const strategy: Strategy = params.get("strategy") === "desktop" ? "desktop" : "mobile";
  // A just-finished scan hands its result over in router state, so it doesn't have to be re-fetched.
  const handedOver = (location.state as { result?: PerformanceResult } | null)?.result;

  const initialState = (): State => {
    if (isDemo) return { status: "done", result: demoResult("https://example.com", strategy) };
    if (isReport && handedOver?.id === reportId) return { status: "done", result: handedOver };
    return { status: "loading" };
  };

  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>(initialState);
  // Reset to the loading state when the requested page changes.
  const requestKey = `${routeId}|${url}|${strategy}|${isDemo}|${attempt}`;
  const [loadedKey, setLoadedKey] = useState(requestKey);
  if (loadedKey !== requestKey) {
    setLoadedKey(requestKey);
    setState(initialState());
  }

  useEffect(() => {
    if (isDemo || (isReport && handedOver?.id === reportId && attempt === 0)) return;
    if (isReport ? reportId === null : !url) return;

    const controller = new AbortController();
    const request =
      reportId !== null ? fetchReport(reportId, controller.signal) : analyzeUrl(url!, strategy, controller.signal);

    request
      .then((result) => {
        if (reportId === null && result.id !== undefined) {
          // Saved to the database — switch to its permanent URL.
          reloadHistory();
          navigate(reportPath(result.id), { replace: true, state: { result } });
        } else {
          setState({ status: "done", result });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        // Session expired: RequireAuth sends the user to /login and back here afterwards.
        if (err instanceof AuthRequiredError) return clearUser();
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Something went wrong.",
          ...(err instanceof AnalyzeError && { title: err.title, suggestion: err.suggestion }),
        });
      });
    return () => controller.abort();
  }, [reportId, isReport, handedOver, url, strategy, isDemo, attempt, navigate, clearUser]);

  // Other saved scans of the same page, for trends and the device comparison.
  const [context, setContext] = useState<{ id: number; data: ReportContext } | null>(null);
  const loadedId = state.status === "done" ? state.result.id : undefined;
  useEffect(() => {
    if (loadedId === undefined) return;
    const controller = new AbortController();
    fetchReportContext(loadedId, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setContext({ id: loadedId, data });
    });
    return () => controller.abort();
  }, [loadedId]);

  // Sidebar section links (/reports/5#vitals) scroll to that card once the report is on screen.
  const ready = state.status === "done";
  useEffect(() => {
    if (!ready) return;
    const id = location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }, [ready, location.hash, location.key]);

  if (isReport ? reportId === null : !isDemo && !url) return <Navigate to="/" replace />;

  if (state.status === "loading") {
    if (isReport) {
      return (
        <div className="content">
          <div className="card state-screen">
            <LoaderCircle className="spin" size={36} />
            <h2>Loading report…</h2>
          </div>
        </div>
      );
    }
    return (
      <div className="content">
        <section className="scan-loading">
          {/* The real address being tested is typed into the 3D browser. */}
          <ScanStage variant="loop" url={url!} focus={0.1} zoom={1.12} className="scan-loading-stage" />
          <div className="scan-loading-head">
            <span className="live-chip">
              <i /> Test running
            </span>
            <h2>
              Analyzing <span>{hostOf(url!)}</span>
            </h2>
            <Elapsed />
          </div>
          <div className="scan-loading-info">
            <p>
              Google PageSpeed Insights runs a {strategy} Lighthouse test on your page, the same test as
              pagespeed.web.dev. If Google can't test it, PerfScope runs Lighthouse here 5 times and keeps the median
              run. This usually takes under a minute, up to about 4. The animation shows what the test does; your real
              results appear here as soon as it finishes.
            </p>
            <ol className="pipeline">
              <li>Check the address is a public website</li>
              <li>Run the Lighthouse test (Google first, local runs if needed)</li>
              <li>Extract Core Web Vitals and opportunities</li>
              <li>Save the report to your history</li>
            </ol>
          </div>
        </section>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="content">
        <div className="card state-screen">
          <TriangleAlert size={36} className="poor-text" />
          <h2>{state.title ?? (isReport ? "We couldn't load this report" : "We couldn't analyze this page")}</h2>
          <p>{state.message}</p>
          <div className="state-actions">
            {state.suggestion && (
              <button
                type="button"
                className="primary-button"
                onClick={() => navigate(resultsPath(state.suggestion!, strategy))}
              >
                Analyze {new URL(state.suggestion).hostname} instead
              </button>
            )}
            <button
              type="button"
              className={state.suggestion ? "secondary-button" : "primary-button"}
              onClick={() => setAttempt((a) => a + 1)}
            >
              <RefreshCw size={15} /> Try again
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setState({ status: "done", result: demoResult(url ?? "https://example.com", strategy) })}
            >
              Show sample report
            </button>
            <Link to="/" className="secondary-button">
              New analysis
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { result } = state;
  const shownStrategy = result.strategy ?? strategy;
  const current = toScanPoint(result, shownStrategy);
  const ctx = context && context.id === result.id ? context.data : null;
  const history = ctx?.history.length ? ctx.history : [current];
  const latest: ReportContext["latestByStrategy"] = { ...ctx?.latestByStrategy };
  if (!ctx) latest[shownStrategy] = current;

  const scanPath = (s: Strategy) => resultsPath(result.url, s);
  const switchDevice = (s: Strategy) => {
    const saved = latest[s];
    navigate(saved && !result.isDemo ? reportPath(saved.id) : scanPath(s));
  };

  return (
    <div className="content dashboard">
      <AnalyzeBanner
        key={`${result.id ?? "demo"}-${shownStrategy}`}
        analyzedUrl={result.url}
        analyzedAt={result.fetchedAt}
        initialStrategy={shownStrategy}
        onAnalyze={(url, s) => navigate(resultsPath(url, s))}
      />

      {result.isDemo && (
        <div className="demo-banner" role="status">
          <TriangleAlert size={16} />
          This is sample data, not a live measurement of {result.url}.
        </div>
      )}

      <TestConditions result={result} />

      {developer && (
        <div className="dev-tools">
          <span>
            <b>Developer</b> Everything below comes from this report's data. Download it to use it in your own tools.
          </span>
          <button type="button" className="secondary-button" onClick={() => downloadReport(result)}>
            <Download size={15} /> Report JSON
          </button>
        </div>
      )}

      <div className="grid row-top">
        <ScoreCard score={result.score} history={history} />
        <VitalsCard
          metrics={result.metrics}
          ranges={result.metricRanges}
          runCount={result.runCount}
          history={history}
          strategy={shownStrategy}
          fieldData={result.fieldData}
          psiLab={result.psiLab}
          onStrategyChange={switchDevice}
          onViewDetails={() => document.getElementById("load-performance")?.scrollIntoView({ behavior: "smooth" })}
        />
      </div>

      {result.psiLab && result.source !== "pagespeed" && (
        <div className="grid row-field">
          <ScoreComparisonCard result={result} psiLab={result.psiLab} strategy={shownStrategy} />
        </div>
      )}

      <div className="grid row-middle">
        <LoadPerformanceCard
          metrics={result.metrics}
          ranges={result.metricRanges}
          runCount={result.runCount}
          history={history}
        />
        <MobileCard
          mobile={latest.mobile}
          scanPath={scanPath("mobile")}
          isCurrent={latest.mobile?.id === current.id}
        />
      </div>

      {result.findings && (
        <div className="grid row-findings">
          <FindingsCard findings={result.findings} network={result.network} />
        </div>
      )}

      {/* Reports saved before findings existed keep the older, evidence-free opportunities card. */}
      <div className={`grid row-bottom${result.findings ? " two" : ""}`}>
        {!result.findings && <OpportunitiesCard issues={result.issues} recommendations={result.recommendations} />}
        <ResourceCard result={result} />
        <DeviceCard latest={latest} scanPath={scanPath} />
      </div>

      <div className="grid row-network">
        <NetworkCard result={result} />
      </div>

      {/* Sample data has no recorded requests, so there's nothing real to show here. */}
      {!result.isDemo && (
        <div className="grid row-network">
          <BackendCard result={result} />
        </div>
      )}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Saves the whole report (exactly what the dashboard shows) as a .json file. */
function downloadReport(result: PerformanceResult) {
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  let host = "report";
  try {
    host = new URL(result.url).hostname;
  } catch {
    // keep "report"
  }
  const date = (result.fetchedAt ?? new Date().toISOString()).slice(0, 10);
  link.href = URL.createObjectURL(blob);
  link.download = `perfscope-${host}-${result.strategy ?? "mobile"}-${date}.json`;
  link.click();
  // Freed a moment later, once the browser has started the download.
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** A stopwatch for the running test: real elapsed time, nothing estimated. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return (
    <p className="elapsed" aria-live="off">
      <span className="elapsed-dot" /> Running for {m}:{s}
    </p>
  );
}
