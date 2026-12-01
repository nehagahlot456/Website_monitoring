import type { NextFunction, Request, Response } from "express";
import type { User } from "./db.ts";

// Each user may start this many analyses per minute. Every analysis launches Chrome or calls
// PageSpeed Insights (which has a daily quota), so without a limit one user — or a script —
// could flood the server. Generous enough for normal use, including React's dev-mode double request.
const MAX_ANALYSES = 10;
const WINDOW_MS = 60_000;

// When each user's recent analyses started (user id → timestamps).
const recentStarts = new Map<number, number[]>();

/** Express middleware for /api/analyze: refuses with 429 once a user goes over the limit. */
export function analyzeRateLimit(_req: Request, res: Response, next: NextFunction) {
  const userId = (res.locals.user as User).id;
  const now = Date.now();
  const starts = (recentStarts.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);

  if (starts.length >= MAX_ANALYSES) {
    const waitSeconds = Math.ceil((WINDOW_MS - (now - starts[0])) / 1000);
    res.status(429).json({
      title: "Too many analyses",
      error: `You can start ${MAX_ANALYSES} analyses per minute. Please wait ${waitSeconds} seconds and try again.`,
    });
    return;
  }

  starts.push(now);
  recentStarts.set(userId, starts);
  next();
}
