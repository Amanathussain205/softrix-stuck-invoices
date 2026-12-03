import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { Db, auditLog } from "@softrix/db";
import { getCurrentSupplier } from "../../services/current-supplier";

export function auditRouter(db: Db): Router {
  const router = Router();

  // Latest 100 actions, newest first.
  router.get("/", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const rows = await db
        .select({
          id: auditLog.id,
          actor: auditLog.actor,
          action: auditLog.action,
          details: auditLog.details,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        .where(eq(auditLog.supplierId, supplier.id))
        .orderBy(desc(auditLog.createdAt))
        .limit(100);
      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
