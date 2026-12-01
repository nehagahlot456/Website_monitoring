import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import type { PerformanceResult, ReportContext, ScanPoint, Strategy, TestConditions } from "../src/types/performance.ts";

const DEFAULT_DB_PATH = path.join(fileURLToPath(new URL("..", import.meta.url)), "data", "perfscope.db");
const DB_PATH = process.env.DATABASE_PATH ?? DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
// WAL keeps one long-lived -wal file instead of creating and deleting a journal on every
// write, which cloud-synced folders (OneDrive, Dropbox) handle far better.
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- "user": tests websites and reads reports. "developer": also sees the technical details.
    role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'developer'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analyses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url         TEXT    NOT NULL,
    strategy    TEXT    NOT NULL,
    score       INTEGER NOT NULL,
    lcp         REAL    NOT NULL,
    inp         REAL,
    cls         REAL    NOT NULL,
    fcp         REAL    NOT NULL,
    ttfb        REAL    NOT NULL,
    speed_index REAL    NOT NULL,
    tbt         REAL    NOT NULL,
    -- The full mapped report, so a saved analysis re-renders exactly as it was measured.
    result_json TEXT    NOT NULL,
    created_at  TEXT    NOT NULL
  );

  CREATE INDEX IF NOT EXISTS analyses_user_created ON analyses (user_id, created_at DESC);
`);

// Databases created before roles existed get the column added; their accounts become "user".
const userColumns = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
if (!userColumns.some((c) => c.name === "role")) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'developer'))");
}

export const ROLES = ["user", "developer"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

interface UserRow extends User {
  password_hash: string;
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db.prepare("SELECT id, name, email, role, password_hash FROM users WHERE email = ?").get(email) as
    | UserRow
    | undefined;
}

export function createUser(name: string, email: string, passwordHash: string, role: Role): User {
  const { lastInsertRowid } = db
    .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)")
    .run(name, email, passwordHash, role);
  return { id: Number(lastInsertRowid), name, email, role };
}

export function setUserRole(userId: number, role: Role) {
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);
}

export function createSession(tokenHash: string, userId: number, expiresAt: Date) {
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    tokenHash,
    userId,
    expiresAt.toISOString(),
  );
}

export function findSessionUser(tokenHash: string): User | undefined {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash, new Date().toISOString()) as User | undefined;
}

export function deleteSession(tokenHash: string) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

export function deleteExpiredSessions() {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
}

export interface AnalysisSummary {
  id: number;
  url: string;
  strategy: Strategy;
  score: number;
  createdAt: string;
}

/** Saves a finished analysis — the extracted metrics as columns plus the full report — and returns its id. */
export function saveAnalysis(userId: number, result: PerformanceResult): number {
  const { metrics: m } = result;
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO analyses
         (user_id, url, strategy, score, lcp, inp, cls, fcp, ttfb, speed_index, tbt, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      userId,
      result.url,
      result.strategy ?? "mobile",
      result.score,
      m.lcp,
      m.inp,
      m.cls,
      m.fcp,
      // The column can't be empty, so an unmeasured TTFB is stored as 0 there; reads take it from
      // the saved report instead (see toScanPoint), where it stays null.
      m.ttfb ?? 0,
      m.speedIndex,
      m.tbt,
      JSON.stringify(result),
      result.fetchedAt ?? new Date().toISOString(),
    );
  return Number(lastInsertRowid);
}

export function listAnalyses(userId: number, limit: number): AnalysisSummary[] {
  return db
    .prepare(
      `SELECT id, url, strategy, score, created_at AS createdAt FROM analyses
       WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(userId, limit) as unknown as AnalysisSummary[];
}

/**
 * Test conditions of the most recent analyses that recorded them — on this machine overall, or
 * for one user's scans of one page and device.
 */
export function recentConditions(
  limit: number,
  scope?: { userId: number; url: string; strategy: Strategy },
): TestConditions[] {
  const where = scope ? "WHERE user_id = ? AND url = ? AND strategy = ?" : "";
  const params = scope ? [scope.userId, scope.url, scope.strategy] : [];
  const rows = db
    .prepare(`SELECT result_json FROM analyses ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(...params, limit) as { result_json: string }[];
  return rows
    .map((r) => (JSON.parse(r.result_json) as PerformanceResult).conditions)
    .filter((c): c is TestConditions => c !== undefined && c.cpuBenchmark > 0);
}

/** Returns a saved report, or undefined when it doesn't exist or belongs to someone else. */
export function getAnalysis(userId: number, id: number): PerformanceResult | undefined {
  const row = db.prepare("SELECT id, result_json FROM analyses WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: number; result_json: string }
    | undefined;
  return row ? { ...(JSON.parse(row.result_json) as PerformanceResult), id: row.id } : undefined;
}

interface ScanRow {
  id: number;
  created_at: string;
  strategy: Strategy;
  score: number;
  lcp: number;
  inp: number | null;
  cls: number;
  fcp: number;
  ttfb: number;
  speed_index: number;
  tbt: number;
  result_json: string;
}

const SCAN_COLUMNS = "id, created_at, strategy, score, lcp, inp, cls, fcp, ttfb, speed_index, tbt, result_json";

function toScanPoint(row: ScanRow): ScanPoint {
  // TTI isn't a column (it was added later), and TTFB's column can't hold "not measured", so both
  // come from the stored report.
  const { tti, ttfb } = (JSON.parse(row.result_json) as PerformanceResult).metrics;
  return {
    id: row.id,
    createdAt: row.created_at,
    strategy: row.strategy,
    score: row.score,
    metrics: {
      lcp: row.lcp,
      inp: row.inp,
      cls: row.cls,
      fcp: row.fcp,
      ttfb: ttfb ?? null,
      speedIndex: row.speed_index,
      tbt: row.tbt,
      ...(tti !== undefined && { tti }),
    },
  };
}

const HISTORY_LIMIT = 20;

/** The same user's other scans of this report's URL, for trends and device comparison. */
export function getReportContext(userId: number, id: number): ReportContext | undefined {
  const current = db
    .prepare("SELECT url, strategy, created_at FROM analyses WHERE id = ? AND user_id = ?")
    .get(id, userId) as { url: string; strategy: Strategy; created_at: string } | undefined;
  if (!current) return undefined;

  const history = (
    db
      .prepare(
        `SELECT ${SCAN_COLUMNS} FROM analyses
         WHERE user_id = ? AND url = ? AND strategy = ? AND (created_at < ? OR id = ?)
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(userId, current.url, current.strategy, current.created_at, id, HISTORY_LIMIT) as unknown as ScanRow[]
  )
    .reverse()
    .map(toScanPoint);

  const latestByStrategy: ReportContext["latestByStrategy"] = {};
  for (const strategy of ["mobile", "desktop"] as const) {
    const row = db
      .prepare(
        `SELECT ${SCAN_COLUMNS} FROM analyses WHERE user_id = ? AND url = ? AND strategy = ?
         ORDER BY created_at DESC, id DESC LIMIT 1`,
      )
      .get(userId, current.url, strategy) as ScanRow | undefined;
    if (row) latestByStrategy[strategy] = toScanPoint(row);
  }
  return { history, latestByStrategy };
}
