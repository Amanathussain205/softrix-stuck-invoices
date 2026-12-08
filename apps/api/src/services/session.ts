import { AsyncLocalStorage } from "node:async_hooks";
import { NextFunction, Request, Response } from "express";
import { createSessionToken, readSessionToken, sessionSecret, SessionData } from "@softrix/security";
import { AUTH_DISABLED, COOKIE_SECURE } from "../config/env";

export const SESSION_COOKIE = "sia_session";
export const SESSION_DAYS = 7;

const secret = sessionSecret();

// The logged-in supplier for the request being handled right now, so
// getCurrentSupplier() can find it without passing `req` everywhere.
const current = new AsyncLocalStorage<{ supplierId: string }>();

export function currentSessionSupplierId(): string | undefined {
  return current.getStore()?.supplierId;
}

// Reads one cookie from the Cookie header (no extra package needed).
function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function readSession(req: Request): SessionData | null {
  return readSessionToken(readCookie(req, SESSION_COOKIE), secret);
}

const cookieOptions = () => ({
  httpOnly: true, // page scripts can't read it
  sameSite: "lax" as const,
  secure: COOKIE_SECURE,
  path: "/",
});

export function startSession(res: Response, supplierId: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60 * 1000;
  const token = createSessionToken({ supplierId, expiresAt: Date.now() + maxAge }, secret);
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge });
}

export function endSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

// Every route after this needs a logged-in supplier. Without one the API answers 401
// and the dashboard sends the user to the login page.
export function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (AUTH_DISABLED) return next();
  const session = readSession(req);
  if (!session) {
    res.status(401).json({ error: "Please log in." });
    return;
  }
  current.run({ supplierId: session.supplierId }, next);
}
