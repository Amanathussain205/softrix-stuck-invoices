import { Router } from "express";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { INVOICE_STATUSES, InvoiceCause, InvoiceStatus } from "@softrix/shared";
import { Db, invoices, customers, purchaseOrders, evidence, diagnoses, fixes } from "@softrix/db";
import { diagnoseInvoices, confidenceThreshold, isInvoiceCause, setCauseByPerson } from "@softrix/diagnosis";
import { prepareFixes } from "@softrix/fixes";
import { getCurrentSupplier } from "../../services/current-supplier";

function daysOverdue(dueDate: string): number {
  const due = new Date(`${dueDate}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((Date.now() - due) / (24 * 60 * 60 * 1000)));
}

// Newest diagnosis for each of these invoices.
async function latestDiagnoses(db: Db, invoiceIds: string[]) {
  if (invoiceIds.length === 0) return new Map<string, typeof diagnoses.$inferSelect>();
  const rows = await db
    .select()
    .from(diagnoses)
    .where(inArray(diagnoses.invoiceId, invoiceIds))
    .orderBy(desc(diagnoses.createdAt));
  const latest = new Map<string, typeof diagnoses.$inferSelect>();
  for (const r of rows) if (!latest.has(r.invoiceId)) latest.set(r.invoiceId, r);
  return latest;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Numbers for the "Recovery" part of the dashboard: how much money the assistant
// has helped get paid, and where the money that is still stuck sits.
async function recoveryNumbers(db: Db, supplierId: string) {
  const all = await db
    .select({ id: invoices.id, amount: invoices.amount, status: invoices.status, updatedAt: invoices.updatedAt })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), isNull(invoices.archivedAt)));
  const ids = all.map((i) => i.id);

  const allFixes = ids.length
    ? await db
        .select({ invoiceId: fixes.invoiceId, status: fixes.status, executedAt: fixes.executedAt })
        .from(fixes)
        .where(inArray(fixes.invoiceId, ids))
    : [];

  // First time a fix was marked done, per invoice.
  const firstDone = new Map<string, Date>();
  for (const f of allFixes) {
    if (f.status !== "EXECUTED" || !f.executedAt) continue;
    const prev = firstDone.get(f.invoiceId);
    if (!prev || f.executedAt < prev) firstDone.set(f.invoiceId, f.executedAt);
  }

  const resolved = all.filter((i) => i.status === "RESOLVED");
  const open = all.filter((i) => i.status !== "RESOLVED");
  const sum = (rows: typeof all) => rows.reduce((n, r) => n + Number(r.amount), 0);

  const withFix = resolved.filter((i) => firstDone.has(i.id));
  // The invoice row is last changed when the sync marks it Resolved, so updatedAt is the paid date.
  const days = withFix.map((i) => Math.max(0, (i.updatedAt.getTime() - firstDone.get(i.id)!.getTime()) / DAY_MS));

  const recoveredTotal = sum(resolved);
  const openTotal = sum(open);

  const diag = await latestDiagnoses(db, open.map((i) => i.id));
  const byCause = new Map<InvoiceCause | "NOT_DIAGNOSED", { count: number; total: number }>();
  for (const i of open) {
    const key = diag.get(i.id)?.cause ?? "NOT_DIAGNOSED";
    const row = byCause.get(key) ?? { count: 0, total: 0 };
    row.count++;
    row.total += Number(i.amount);
    byCause.set(key, row);
  }

  const countFixes = (status: string) => allFixes.filter((f) => f.status === status).length;

  return {
    recovered: { count: resolved.length, total: recoveredTotal },
    recoveredAfterFix: { count: withFix.length, total: sum(withFix) },
    stillStuck: { count: open.length, total: openTotal },
    // Share of the money that has been paid, out of all overdue money tracked so far.
    recoveryRate: recoveredTotal + openTotal > 0 ? recoveredTotal / (recoveredTotal + openTotal) : null,
    avgDaysFixToPaid: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
    fixes: { done: countFixes("EXECUTED"), toDo: countFixes("APPROVED"), waiting: countFixes("PENDING_APPROVAL") },
    stuckByCause: [...byCause.entries()]
      .map(([cause, v]) => ({ cause, ...v }))
      .sort((a, b) => b.total - a.total),
  };
}

// Ids are UUIDs; anything else cannot exist, so answer 404 before touching the database.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function invoicesRouter(db: Db): Router {
  const router = Router();

  router.param("id", (_req, res, next, id: string) => {
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  });

  // List of tracked invoices, optionally filtered by ?status=OVERDUE
  router.get("/", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const status = String(req.query.status ?? "");
      const statusFilter = (INVOICE_STATUSES as readonly string[]).includes(status)
        ? eq(invoices.status, status as InvoiceStatus)
        : undefined;

      const rows = await db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          customerName: customers.name,
          amount: invoices.amount,
          currency: invoices.currency,
          dueDate: invoices.dueDate,
          status: invoices.status,
          lastSyncedAt: invoices.lastSyncedAt,
        })
        .from(invoices)
        .innerJoin(customers, eq(invoices.customerId, customers.id))
        .where(and(eq(invoices.supplierId, supplier.id), isNull(invoices.archivedAt), statusFilter))
        .orderBy(asc(invoices.dueDate));

      const diag = await latestDiagnoses(db, rows.map((r) => r.id));

      res.json(
        rows.map((r) => ({
          ...r,
          amount: Number(r.amount),
          daysOverdue: daysOverdue(r.dueDate),
          cause: diag.get(r.id)?.cause ?? null,
          confidence: diag.get(r.id)?.confidence ?? null,
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  // Numbers for the dashboard cards.
  router.get("/summary", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const rows = await db
        .select({
          status: invoices.status,
          count: sql<number>`count(*)::int`,
          total: sql<string>`coalesce(sum(${invoices.amount}), 0)`,
        })
        .from(invoices)
        .where(and(eq(invoices.supplierId, supplier.id), isNull(invoices.archivedAt)))
        .groupBy(invoices.status);

      const byStatus = Object.fromEntries(
        INVOICE_STATUSES.map((s) => {
          const row = rows.find((r) => r.status === s);
          return [s, { count: row?.count ?? 0, total: Number(row?.total ?? 0) }];
        }),
      );
      res.json({ byStatus });
    } catch (err) {
      next(err);
    }
  });

  // Recovery numbers for the dashboard.
  router.get("/recovery", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await recoveryNumbers(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  // "Diagnose now": label every open invoice with a cause.
  router.post("/diagnose", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await diagnoseInvoices(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  // The supplier confirms the diagnosed cause or corrects it. Body: { cause: "MISSING_DOCUMENT" }
  // A fix for the cause is prepared straight away, so it shows up on the Approvals page.
  router.post("/:id/cause", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const cause: unknown = req.body?.cause;
      if (!isInvoiceCause(cause)) {
        res.status(400).json({ error: "Pick one of the causes from the list." });
        return;
      }
      const result = await setCauseByPerson(db, supplier.id, req.params.id, cause);
      const prepared = cause === "UNKNOWN" ? null : await prepareFixes(db, supplier.id);
      res.json({ ...result, fixPrepared: (prepared?.prepared ?? 0) > 0 });
    } catch (err) {
      next(err);
    }
  });

  // One invoice with its customer, purchase order, diagnosis and all evidence found so far.
  router.get("/:id", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [row] = await db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          quickbooksInvoiceId: invoices.quickbooksInvoiceId,
          amount: invoices.amount,
          currency: invoices.currency,
          dueDate: invoices.dueDate,
          status: invoices.status,
          aribaInvoiceId: invoices.aribaInvoiceId,
          lastSyncedAt: invoices.lastSyncedAt,
          archivedAt: invoices.archivedAt,
          customerName: customers.name,
          customerEmail: customers.email,
          poNumber: purchaseOrders.poNumber,
        })
        .from(invoices)
        .innerJoin(customers, eq(invoices.customerId, customers.id))
        .leftJoin(purchaseOrders, eq(invoices.purchaseOrderId, purchaseOrders.id))
        .where(and(eq(invoices.id, req.params.id), eq(invoices.supplierId, supplier.id)));

      if (!row) {
        res.status(404).json({ error: "Invoice not found" });
        return;
      }

      const items = await db
        .select({
          id: evidence.id,
          source: evidence.source,
          summary: evidence.summary,
          excerpt: evidence.excerpt,
          occurredAt: evidence.occurredAt,
          capturedAt: evidence.capturedAt,
        })
        .from(evidence)
        .where(eq(evidence.invoiceId, row.id))
        .orderBy(desc(evidence.occurredAt));

      const d = (await latestDiagnoses(db, [row.id])).get(row.id);
      const diagnosis = d
        ? {
            cause: d.cause,
            confidence: d.confidence,
            citedText: d.citedText,
            evidenceIds: d.evidenceIds,
            createdAt: d.createdAt,
            method: d.method,
            reason: d.reason,
            threshold: confidenceThreshold(),
          }
        : null;

      const invoiceFixes = await db
        .select({
          id: fixes.id,
          type: fixes.type,
          status: fixes.status,
          summary: fixes.summary,
          error: fixes.error,
          createdAt: fixes.createdAt,
          executedAt: fixes.executedAt,
        })
        .from(fixes)
        .where(eq(fixes.invoiceId, row.id))
        .orderBy(desc(fixes.createdAt));

      res.json({
        ...row,
        amount: Number(row.amount),
        daysOverdue: daysOverdue(row.dueDate),
        cause: d?.cause ?? null,
        confidence: d?.confidence ?? null,
        diagnosis,
        fixes: invoiceFixes,
        evidence: items,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
