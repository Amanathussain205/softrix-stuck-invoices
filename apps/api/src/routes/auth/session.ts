import { Router } from "express";
import { eq } from "drizzle-orm";
import { Db, suppliers, auditLog } from "@softrix/db";
import { verifyPassword } from "@softrix/security";
import { AUTH_DISABLED } from "../../config/env";
import { endSession, readSession, startSession } from "../../services/session";
import { getCurrentSupplier } from "../../services/current-supplier";

// Slows down password guessing: at most 10 failed tries per address in 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const fails = new Map<string, { count: number; since: number }>();

function tooManyFails(key: string): boolean {
  const f = fails.get(key);
  if (!f || Date.now() - f.since > WINDOW_MS) return false;
  return f.count >= MAX_FAILS;
}

function recordFail(key: string) {
  const f = fails.get(key);
  if (!f || Date.now() - f.since > WINDOW_MS) fails.set(key, { count: 1, since: Date.now() });
  else f.count++;
}

// Log in, log out, and "who am I". These routes work without being logged in.
export function sessionRouter(db: Db): Router {
  const router = Router();

  router.post("/login", async (req, res, next) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const key = req.ip ?? "unknown";

      if (tooManyFails(key)) {
        res.status(429).json({ error: "Too many failed tries. Wait 15 minutes and try again." });
        return;
      }
      if (!email || !password) {
        res.status(400).json({ error: "Enter your email and password." });
        return;
      }

      const [supplier] = await db.select().from(suppliers).where(eq(suppliers.email, email));
      const ok = !!supplier && (await verifyPassword(password, supplier.passwordHash));
      if (!ok) {
        recordFail(key);
        // Same answer for "no such email" and "wrong password", so emails can't be guessed.
        res.status(401).json({ error: "Wrong email or password." });
        return;
      }

      fails.delete(key);
      startSession(res, supplier.id);
      await db.insert(auditLog).values({ supplierId: supplier.id, actor: "SUPPLIER_USER", action: "LOGGED_IN", details: {} });
      res.json({ name: supplier.name, email: supplier.email });
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", (_req, res) => {
    endSession(res);
    res.json({ ok: true });
  });

  router.get("/me", async (req, res, next) => {
    try {
      if (AUTH_DISABLED) {
        const s = await getCurrentSupplier(db);
        res.json({ name: s.name, email: s.email, loginDisabled: true });
        return;
      }
      const session = readSession(req);
      const [supplier] = session
        ? await db.select().from(suppliers).where(eq(suppliers.id, session.supplierId))
        : [];
      if (!supplier) {
        res.status(401).json({ error: "Please log in." });
        return;
      }
      res.json({ name: supplier.name, email: supplier.email, loginDisabled: false });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
