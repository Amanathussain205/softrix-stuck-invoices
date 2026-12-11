import { Router } from "express";
import { and, desc, eq, isNull } from "drizzle-orm";
import { FIX_STATUSES, FixStatus } from "@softrix/shared";
import { Db, fixes, invoices, customers, diagnoses, auditLog } from "@softrix/db";
import { createGmailDraft } from "@softrix/gmail";
import { approveFix, completeFix, editFix, prepareFixes, rejectFix, updateFixProgress } from "@softrix/fixes";
import { getCurrentSupplier } from "../../services/current-supplier";

// Ids are UUIDs; anything else cannot exist, so answer 404 before touching the database.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function fixesRouter(db: Db): Router {
  const router = Router();

  router.param("id", (_req, res, next, id: string) => {
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  });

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
        .where(and(eq(invoices.supplierId, supplier.id), isNull(invoices.archivedAt), statusFilter))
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

  // Change a fix before approving it. Body: { summary, steps: string[], email?: { to, subject, body } }
  router.post("/:id/edit", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await editFix(db, supplier.id, req.params.id, req.body));
    } catch (err) {
      next(err);
    }
  });

  // Save the fix's buyer email as a draft in the supplier's Gmail (never sent from here).
  // Only for approved fixes, so nothing happens before the supplier says yes.
  router.post("/:id/gmail-draft", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [row] = await db
        .select({ fix: fixes, invoiceNumber: invoices.invoiceNumber })
        .from(fixes)
        .innerJoin(invoices, eq(fixes.invoiceId, invoices.id))
        .where(and(eq(fixes.id, req.params.id), eq(invoices.supplierId, supplier.id)));
      if (!row) {
        res.status(404).json({ error: "Fix not found" });
        return;
      }
      if (row.fix.status !== "APPROVED") {
        res.status(409).json({ error: "Approve the fix first. Drafts are made for fixes on your to-do list." });
        return;
      }
      const payload = (row.fix.payload ?? {}) as Record<string, unknown>;
      const email = payload.email as { to: string | null; subject: string; body: string } | undefined;
      if (!email) {
        res.status(409).json({ error: "This fix has no email to save." });
        return;
      }

      const draft = await createGmailDraft(db, supplier.id, email);
      const gmailDraft = { id: draft.draftId, account: draft.gmailAccount, createdAt: new Date().toISOString() };
      await db
        .update(fixes)
        .set({ payload: { ...payload, gmailDraft } })
        .where(and(eq(fixes.id, row.fix.id), eq(fixes.status, "APPROVED")));
      await db.insert(auditLog).values({
        supplierId: supplier.id,
        invoiceId: row.fix.invoiceId,
        actor: "SUPPLIER_USER",
        action: "GMAIL_DRAFT_CREATED",
        details: { fixId: row.fix.id, invoiceNumber: row.invoiceNumber, to: email.to, account: draft.gmailAccount },
      });
      res.json(gmailDraft);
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

  // Tick / untick checklist steps of an approved fix. Body: { doneSteps: number[] }
  router.post("/:id/progress", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const doneSteps = Array.isArray(req.body?.doneSteps) ? req.body.doneSteps.map(Number) : [];
      res.json(await updateFixProgress(db, supplier.id, req.params.id, doneSteps));
    } catch (err) {
      next(err);
    }
  });

  // "Mark as done": the supplier finished every step. Body: { note?: string }
  router.post("/:id/complete", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 500) : undefined;
      res.json(await completeFix(db, supplier.id, req.params.id, note));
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
