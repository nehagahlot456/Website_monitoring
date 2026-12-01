import cors from "cors";
import express from "express";
import { normalizeUrl } from "../src/lib/normalizeUrl.ts";
import { endSession, currentUser, hashPassword, requireAuth, startSession, verifyPassword } from "./auth.ts";
import { createUser, deleteExpiredSessions, findUserByEmail, getAnalysis, getReportContext, isRole, listAnalyses, saveAnalysis, setUserRole, type User } from "./db.ts";
import { LighthouseAbortedError, LighthouseRunError, runLighthouse, sweepStaleProfiles } from "./lighthouse.ts";
import { mapLighthouseResult } from "./mapLighthouse.ts";
import { conditionWarnings } from "./conditions.ts";
import { fetchPageSpeed } from "./pagespeed.ts";
import { analyzeRateLimit } from "./rateLimit.ts";
import { checkPublicUrl } from "./ssrf.ts";
import { botCheckProblem, isBotCheckPage } from "./urlProblems.ts";
import type { PerformanceResult } from "../src/types/performance.ts";

sweepStaleProfiles();
deleteExpiredSessions();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 3001;

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function readCredentials(body: unknown) {
  const { name, email, password } = (body ?? {}) as Record<string, unknown>;
  return {
    name: typeof name === "string" ? name.trim() : "",
    email: typeof email === "string" ? email.trim().toLowerCase() : "",
    password: typeof password === "string" ? password : "",
  };
}

app.post("/api/auth/signup", async (req, res) => {
  const { name, email, password } = readCredentials(req.body);
  // Missing means "user" (the default); anything else that isn't a known role is refused.
  const role = (req.body as Record<string, unknown> | undefined)?.role ?? "user";
  if (!isRole(role)) {
    res.status(400).json({ error: "Please choose an account type." });
    return;
  }
  if (!name) {
    res.status(400).json({ error: "Please enter your name." });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    return;
  }
  if (findUserByEmail(email)) {
    res.status(409).json({ error: "An account with this email already exists. Try logging in." });
    return;
  }
  const user = createUser(name, email, await hashPassword(password), role);
  startSession(res, user.id);
  res.status(201).json({ user });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = readCredentials(req.body);
  const row = email ? findUserByEmail(email) : undefined;
  // Same message whether the email or the password is wrong, so the form can't be used to
  // discover which emails have accounts.
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    res.status(401).json({ error: "Incorrect email or password." });
    return;
  }
  startSession(res, row.id);
  res.json({ user: { id: row.id, name: row.name, email: row.email, role: row.role } });
});

app.post("/api/auth/logout", (req, res) => {
  endSession(req, res);
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Not logged in." });
    return;
  }
  res.json({ user });
});

// Switches the signed-in account between "user" and "developer". A role only changes what the
// account is shown, never whose data it can reach, so people can switch it themselves.
app.patch("/api/auth/me", requireAuth, (req, res) => {
  const user = res.locals.user as User;
  const role = (req.body as Record<string, unknown> | undefined)?.role;
  if (!isRole(role)) {
    res.status(400).json({ error: "Unknown account type." });
    return;
  }
  setUserRole(user.id, role);
  res.json({ user: { ...user, role } });
});

app.get("/api/analyses", requireAuth, (_req, res) => {
  const user = res.locals.user as User;
  res.json({ analyses: listAnalyses(user.id, 20) });
});

app.get("/api/analyses/:id", requireAuth, (req, res) => {
  const user = res.locals.user as User;
  const result = getAnalysis(user.id, Number(req.params.id));
  if (!result) {
    res.status(404).json({ error: "This report doesn't exist or isn't yours." });
    return;
  }
  res.json(result);
});

app.get("/api/analyses/:id/context", requireAuth, (req, res) => {
  const user = res.locals.user as User;
  const context = getReportContext(user.id, Number(req.params.id));
  if (!context) {
    res.status(404).json({ error: "This report doesn't exist or isn't yours." });
    return;
  }
  res.json(context);
});

app.post("/api/analyze", requireAuth, analyzeRateLimit, async (req, res) => {
  const { url: rawUrl, strategy: rawStrategy } = (req.body ?? {}) as Record<string, unknown>;
  const url = typeof rawUrl === "string" ? normalizeUrl(rawUrl) : null;
  if (!url) {
    res.status(400).json({ error: "A valid website URL is required." });
    return;
  }
  const strategy = rawStrategy === "desktop" ? "desktop" : "mobile";

  // SSRF protection: never test this computer or a private network (see server/ssrf.ts).
  const privateAddress = await checkPublicUrl(new URL(url));
  if (privateAddress) {
    res.status(400).json({ error: privateAddress.message, title: privateAddress.title });
    return;
  }

  // Lets an abandoned request (client disconnected, e.g. React StrictMode's dev-only
  // mount→cleanup→remount) stop its in-flight Chrome/Lighthouse work instead of running
  // to completion pointlessly and blocking the next real request behind it in the queue.
  // This has to be `res`, not `req` — `req`'s 'close' fires as soon as express.json() finishes
  // *reading* the body, long before the client actually disconnects, which aborted every
  // request instantly and hung Chrome mid-launch.
  const controller = new AbortController();
  res.on("close", () => controller.abort());

  try {
    // Google PageSpeed Insights is the reference everyone compares against, so its own Lighthouse
    // run (on Google's servers) drives the whole report: score, lab metrics, opportunities and
    // resources then match pagespeed.web.dev exactly, instead of depending on this computer's CPU
    // and network. Only if PSI can't test the page (no key, quota, error) do the local runs fill in.
    // fetchPageSpeed never rejects.
    const { lhr: psiLhr, ...pageSpeed } = await fetchPageSpeed(url, strategy, controller.signal);
    if (res.writableEnded) return;
    let mapped: PerformanceResult;
    if (psiLhr) {
      mapped = { ...mapLighthouseResult(psiLhr, strategy), source: "pagespeed" };
    } else {
      const { median, runs, discarded } = await runLighthouse(url, strategy, controller.signal);
      if (res.writableEnded) return;
      // A robot-check page's numbers belong to that page, not the site, so they're never reported.
      if (isBotCheckPage(median.finalUrl)) throw LighthouseRunError.from(botCheckProblem(new URL(url)));
      const local = mapLighthouseResult(median, strategy, runs, discarded);
      mapped = {
        ...local,
        source: "local",
        warnings: [...(local.warnings ?? []), ...conditionWarnings(local, (res.locals.user as User).id)],
      };
    }
    // INP can't be measured in a lab run at all; the only real value is the real-user one.
    const fieldInp = pageSpeed.fieldData.status === "ok" ? pageSpeed.fieldData.data.metrics.inp?.p75 : undefined;
    const result = { ...mapped, metrics: { ...mapped.metrics, inp: fieldInp ?? null }, ...pageSpeed };
    const id = saveAnalysis((res.locals.user as User).id, result);
    res.json({ ...result, id });
  } catch (err) {
    if (err instanceof LighthouseAbortedError || res.writableEnded) return;
    console.error(`[analyze] ${url} (${strategy}) failed:`, err);
    const message = err instanceof Error ? err.message : "Failed to analyze the page.";
    // A URL problem (no such domain, 404, bad certificate…) carries its own heading and, for a
    // typo, a corrected URL, so the error screen can say what's wrong instead of a generic failure.
    const problem = err instanceof LighthouseRunError ? { title: err.title, suggestion: err.suggestion } : {};
    res.status(502).json({ error: message, ...problem });
  }
});

const httpServer = app
  .listen(PORT, () => {
    console.log(`PerfScope backend listening on http://localhost:${PORT}`);
  })
  .on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      // Both `npm run dev` and the Vite dev server's own backend plugin try to start this,
      // so whichever loses the race exiting quietly (instead of crashing) is expected, not a bug.
      console.log(`[server] port ${PORT} is already in use — assuming another instance is running.`);
      process.exit(0);
    }
    throw err;
  });

process.on("SIGTERM", () => httpServer.close());
process.on("SIGINT", () => httpServer.close());
