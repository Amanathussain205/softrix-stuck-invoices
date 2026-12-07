import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { FIX_STATUSES, FixStatus } from "@softrix/shared";
import { Db, fixes, invoices, customers, diagnoses } from "@softrix/db";
import { approveFix, prepareFixes, rejectFix } from "@softrix/fixes";
import { getCurrentSupplier } from "../../services/current-supplier";

export function fixesRouter(db: Db): Router {
  const router = Router();

  // Fixes for the Approvals page, newest first. Optional ?status=PENDING_APPROVAL
  router.get("/", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const status = String(req.query.status ?? "");
      const statusFilter = (FIX_STATUSES as readonly string[]).includes(status)
        ? eq(fixes.status, status as FixStatus)
        : undefined;

      const rows = await db
        .select({
          id: fixes.id,
          invoiceId: fixes.invoiceId,
          type: fixes.type,
          status: fixes.status,
          summary: fixes.summary,
          payload: fixes.payload,
          error: fixes.error,
          createdAt: fixes.createdAt,
          approvedAt: fixes.approvedAt,
          executedAt: fixes.executedAt,
          invoiceNumber: invoices.invoiceNumber,
          amount: invoices.amount,
          currency: invoices.currency,
          customerName: customers.name,
          cause: diagnoses.cause,
          confidence: diagnoses.confidence,
          citedText: diagnoses.citedText,
        })
        .from(fixes)
        .innerJoin(invoices, eq(fixes.invoiceId, invoices.id))
        .innerJoin(customers, eq(invoices.customerId, customers.id))
        .leftJoin(diagnoses, eq(fixes.diagnosisId, diagnoses.id))
        .where(and(eq(invoices.supplierId, supplier.id), statusFilter))
        .orderBy(desc(fixes.createdAt));

      res.json(rows.map((r) => ({ ...r, amount: Number(r.amount) })));
    } catch (err) {
      next(err);
    }
  });

  // "Prepare fixes": write a fix for every diagnosed invoice.
  router.post("/prepare", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await prepareFixes(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/approve", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await approveFix(db, supplier.id, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/reject", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
      res.json(await rejectFix(db, supplier.id, req.params.id, reason));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
