import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { Db, suppliers } from "@softrix/db";
import { runFullCheck } from "@softrix/pipeline";

// Daily full check for every supplier, called by Vercel Cron (see apps/api/vercel.json).
// Replaces `npm run scheduler`, which needs a program running all day.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anyone else gets 401.
function authorized(header: string | undefined): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function cronRouter(db: Db): Router {
  const router = Router();

  router.get("/daily-check", async (req, res, next) => {
    if (!process.env.CRON_SECRET) {
      res.status(503).json({ error: "CRON_SECRET is not set" });
      return;
    }
    if (!authorized(req.headers.authorization)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    try {
      const all = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);
      const results = [];
      for (const s of all) {
        try {
          const steps = await runFullCheck(db, s.id);
          results.push({ supplier: s.name, steps: steps.map((st) => ({ step: st.step, status: st.status })) });
        } catch (err) {
          // One supplier failing (e.g. an expired connection) must not stop the others.
          console.error(`Daily check failed for ${s.name}:`, err);
          results.push({ supplier: s.name, error: err instanceof Error ? err.message : String(err) });
        }
      }
      res.json({ ranAt: new Date().toISOString(), suppliers: results });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
