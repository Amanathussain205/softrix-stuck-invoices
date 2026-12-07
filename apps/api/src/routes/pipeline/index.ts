import { Router } from "express";
import { Db } from "@softrix/db";
import { runFullCheck } from "@softrix/pipeline";
import { getCurrentSupplier } from "../../services/current-supplier";

export function pipelineRouter(db: Db): Router {
  const router = Router();

  // "Run full check": sync → Gmail → Ariba → diagnose → prepare fixes.
  router.post("/run", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json({ steps: await runFullCheck(db, supplier.id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
