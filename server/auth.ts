import * as crypto from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { createSession, deleteSession, findSessionUser, type User } from "./db.ts";

const scrypt = promisify(crypto.scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const COOKIE_NAME = "perfscope_session";
const SESSION_DAYS = 30;
const KEY_LENGTH = 64;

/** Hashes a password as `scrypt$<salt hex>$<hash hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Only a hash of the session token is stored, so a leaked database can't be used to log in.
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

function readSessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE_NAME) return decodeURIComponent(value.join("="));
  }
  return undefined;
}

export function startSession(res: Response, userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  createSession(hashToken(token), userId, expiresAt);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
}

export function endSession(req: Request, res: Response) {
  const token = readSessionToken(req);
  if (token) deleteSession(hashToken(token));
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

export function currentUser(req: Request): User | undefined {
  const token = readSessionToken(req);
  return token ? findSessionUser(hashToken(token)) : undefined;
}

/** Rejects the request with 401 unless it carries a valid session; otherwise sets `res.locals.user`. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Please log in to continue." });
    return;
  }
  res.locals.user = user;
  next();
}
