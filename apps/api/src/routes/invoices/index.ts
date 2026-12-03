import { Router } from "express";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { INVOICE_STATUSES, InvoiceStatus } from "@softrix/shared";
import { Db, invoices, customers, purchaseOrders, evidence } from "@softrix/db";
import { getCurrentSupplier } from "../../services/current-supplier";

function daysOverdue(dueDate: string): number {
  const due = new Date(`${dueDate}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((Date.now() - due) / (24 * 60 * 60 * 1000)));
}

export function invoicesRouter(db: Db): Router {
  const router = Router();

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
        .where(and(eq(invoices.supplierId, supplier.id), statusFilter))
        .orderBy(asc(invoices.dueDate));

      res.json(rows.map((r) => ({ ...r, amount: Number(r.amount), daysOverdue: daysOverdue(r.dueDate) })));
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
        .where(eq(invoices.supplierId, supplier.id))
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

  // One invoice with its customer, purchase order and all evidence found so far.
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

      res.json({ ...row, amount: Number(row.amount), daysOverdue: daysOverdue(row.dueDate), evidence: items });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
