import { and, desc, eq, inArray } from "drizzle-orm";
import {
  Db,
  invoices,
  customers,
  purchaseOrders,
  suppliers,
  diagnoses,
  documents,
  fixes,
  auditLog,
} from "@softrix/db";
import { buildFix } from "./builders";

export interface PrepareResult {
  supplierId: string;
  invoicesChecked: number;
  prepared: number;
  skipped: number; // already had a fix waiting, or no fix exists for the cause
}

function daysOverdue(dueDate: string): number {
  const due = new Date(`${dueDate}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((Date.now() - due) / (24 * 60 * 60 * 1000)));
}

// Workflow step 4 (Prepare): for every diagnosed invoice, write the fix and put it
// in the approval queue. Nothing is carried out here.
export async function prepareFixes(db: Db, supplierId: string): Promise<PrepareResult> {
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw new Error(`Supplier ${supplierId} not found`);

  const [w9] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.supplierId, supplierId), eq(documents.type, "W9")))
    .limit(1);

  const rows = await db
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      amount: invoices.amount,
      currency: invoices.currency,
      dueDate: invoices.dueDate,
      aribaInvoiceId: invoices.aribaInvoiceId,
      customerName: customers.name,
      customerEmail: customers.email,
      poNumber: purchaseOrders.poNumber,
    })
    .from(invoices)
    .innerJoin(customers, eq(invoices.customerId, customers.id))
    .leftJoin(purchaseOrders, eq(invoices.purchaseOrderId, purchaseOrders.id))
    .where(and(eq(invoices.supplierId, supplierId), eq(invoices.status, "DIAGNOSED")));

  const result: PrepareResult = { supplierId, invoicesChecked: rows.length, prepared: 0, skipped: 0 };

  for (const inv of rows) {
    const [waiting] = await db
      .select({ id: fixes.id })
      .from(fixes)
      .where(and(eq(fixes.invoiceId, inv.id), inArray(fixes.status, ["PENDING_APPROVAL", "APPROVED"])))
      .limit(1);
    const [diagnosis] = await db
      .select()
      .from(diagnoses)
      .where(eq(diagnoses.invoiceId, inv.id))
      .orderBy(desc(diagnoses.createdAt))
      .limit(1);

    // Never re-propose a fix the supplier already rejected for this same diagnosis.
    const [rejected] = diagnosis
      ? await db
          .select({ id: fixes.id })
          .from(fixes)
          .where(and(eq(fixes.diagnosisId, diagnosis.id), eq(fixes.status, "REJECTED")))
          .limit(1)
      : [];

    const proposed =
      !waiting && !rejected && diagnosis
        ? buildFix(diagnosis.cause, {
            invoiceNumber: inv.invoiceNumber,
            amount: Number(inv.amount),
            currency: inv.currency,
            dueDate: inv.dueDate,
            daysOverdue: daysOverdue(inv.dueDate),
            customerName: inv.customerName,
            customerEmail: inv.customerEmail,
            poNumber: inv.poNumber,
            supplierName: supplier.name,
            aribaInvoiceId: inv.aribaInvoiceId,
            citedText: diagnosis.citedText,
            hasW9OnFile: !!w9,
          })
        : null;

    if (!proposed || !diagnosis) {
      result.skipped++;
      continue;
    }

    const [fix] = await db
      .insert(fixes)
      .values({
        invoiceId: inv.id,
        diagnosisId: diagnosis.id,
        type: proposed.type,
        summary: proposed.summary,
        payload: proposed.payload as unknown as Record<string, unknown>,
      })
      .returning({ id: fixes.id });
    await db.update(invoices).set({ status: "AWAITING_APPROVAL" }).where(eq(invoices.id, inv.id));
    await db.insert(auditLog).values({
      supplierId,
      invoiceId: inv.id,
      actor: "SYSTEM",
      action: "FIX_PREPARED",
      details: { fixId: fix.id, type: proposed.type, invoiceNumber: inv.invoiceNumber },
    });
    result.prepared++;
  }

  return result;
}

async function loadFix(db: Db, supplierId: string, fixId: string) {
  const [row] = await db
    .select({ fix: fixes, invoiceNumber: invoices.invoiceNumber })
    .from(fixes)
    .innerJoin(invoices, eq(fixes.invoiceId, invoices.id))
    .where(and(eq(fixes.id, fixId), eq(invoices.supplierId, supplierId)));
  if (!row) throw new Error("Fix not found");
  if (row.fix.status !== "PENDING_APPROVAL") {
    throw new Error(`This fix is already ${row.fix.status.toLowerCase().replace(/_/g, " ")}`);
  }
  return row;
}

// The supplier said yes: record the approval, then carry the fix out.
// Demo mode: Gmail access is read-only and there is no Ariba account yet, so
// "carrying out" means the email is ready to copy and the Ariba steps are
// recorded as simulated. Real sending comes with Gmail send access + Ariba.
export async function approveFix(db: Db, supplierId: string, fixId: string) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId);
  const now = new Date();

  await db.update(fixes).set({ status: "APPROVED", approvedAt: now }).where(eq(fixes.id, fix.id));
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SUPPLIER_USER",
    action: "FIX_APPROVED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber },
  });

  const outcome = {
    mode: "demo",
    message:
      "Simulated: the Ariba steps were not run (no Ariba account yet) and the email was not sent " +
      "(Gmail access is read-only). Copy the email below and send it yourself.",
    executedAt: now.toISOString(),
  };
  await db
    .update(fixes)
    .set({ status: "EXECUTED", executedAt: now, payload: { ...(fix.payload ?? {}), outcome } })
    .where(eq(fixes.id, fix.id));
  await db.update(invoices).set({ status: "FIX_IN_PROGRESS" }).where(eq(invoices.id, fix.invoiceId));
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SYSTEM",
    action: "FIX_EXECUTED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber, mode: "demo" },
  });

  return { id: fix.id, status: "EXECUTED" as const, outcome };
}

// The supplier said no: nothing is done, and a person takes over the invoice.
export async function rejectFix(db: Db, supplierId: string, fixId: string, reason?: string) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId);

  await db.update(fixes).set({ status: "REJECTED", error: reason ?? null }).where(eq(fixes.id, fix.id));
  await db.update(invoices).set({ status: "NEEDS_HUMAN" }).where(eq(invoices.id, fix.invoiceId));
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SUPPLIER_USER",
    action: "FIX_REJECTED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber, reason: reason ?? null },
  });

  return { id: fix.id, status: "REJECTED" as const };
}
