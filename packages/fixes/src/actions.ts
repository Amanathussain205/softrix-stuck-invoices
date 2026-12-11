import { and, desc, eq, inArray, isNull } from "drizzle-orm";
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
    .where(and(eq(invoices.supplierId, supplierId), eq(invoices.status, "DIAGNOSED"), isNull(invoices.archivedAt)));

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

    // A fix was already carried out once and the invoice is still unpaid: this is a follow-up.
    const [doneBefore] = await db
      .select({ id: fixes.id })
      .from(fixes)
      .where(and(eq(fixes.invoiceId, inv.id), eq(fixes.status, "EXECUTED")))
      .limit(1);
    if (doneBefore) proposed.summary = `Follow-up: ${proposed.summary}`;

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

type FixStatusValue = (typeof fixes.$inferSelect)["status"];

// An error the user caused (wrong step, unknown fix), not a server failure.
// `status` is the HTTP status the API should answer with.
export class FixActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "FixActionError";
  }
}

const STATUS_WORDS: Record<FixStatusValue, string> = {
  PENDING_APPROVAL: "still waiting for approval — approve it first",
  APPROVED: "already approved and on your to-do list",
  EXECUTED: "already done",
  REJECTED: "already rejected",
  FAILED: "marked as failed",
  SUPERSEDED: "replaced by a newer fix",
};

async function loadFix(db: Db, supplierId: string, fixId: string, expected: FixStatusValue) {
  const [row] = await db
    .select({ fix: fixes, invoiceNumber: invoices.invoiceNumber })
    .from(fixes)
    .innerJoin(invoices, eq(fixes.invoiceId, invoices.id))
    .where(and(eq(fixes.id, fixId), eq(invoices.supplierId, supplierId)));
  if (!row) throw new FixActionError("Fix not found", 404);
  if (row.fix.status !== expected) {
    throw new FixActionError(`This fix is ${STATUS_WORDS[row.fix.status]}.`, 409);
  }
  return row;
}

// Change a fix's status only if it is still in the expected status. If two
// clicks arrive at the same time, only the first one wins.
async function moveFix(
  db: Db,
  fixId: string,
  from: FixStatusValue,
  set: Partial<typeof fixes.$inferInsert>,
) {
  const updated = await db
    .update(fixes)
    .set(set)
    .where(and(eq(fixes.id, fixId), eq(fixes.status, from)))
    .returning({ id: fixes.id });
  if (updated.length === 0) throw new FixActionError("This fix was just changed by someone else. Reload the page.", 409);
}

// The supplier said yes. The fix becomes a to-do list for the supplier:
// until the Ariba automation and Gmail sending exist, a person does the steps
// (with the email already written) and then clicks "Mark as done".
export async function approveFix(db: Db, supplierId: string, fixId: string) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId, "PENDING_APPROVAL");

  await moveFix(db, fix.id, "PENDING_APPROVAL", {
    status: "APPROVED",
    approvedAt: new Date(),
    payload: { ...(fix.payload ?? {}), doneSteps: [] },
  });
  await db.update(invoices).set({ status: "FIX_IN_PROGRESS" }).where(eq(invoices.id, fix.invoiceId));
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SUPPLIER_USER",
    action: "FIX_APPROVED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber },
  });

  return { id: fix.id, status: "APPROVED" as const };
}

// Save which checklist steps the supplier has ticked, so they survive a page reload.
export async function updateFixProgress(db: Db, supplierId: string, fixId: string, doneSteps: number[]) {
  const { fix } = await loadFix(db, supplierId, fixId, "APPROVED");
  const steps = fix.payload?.steps;
  const total = Array.isArray(steps) ? steps.length : 0;
  const clean = [...new Set(doneSteps.filter((n) => Number.isInteger(n) && n >= 0 && n < total))].sort((a, b) => a - b);

  await moveFix(db, fix.id, "APPROVED", { payload: { ...(fix.payload ?? {}), doneSteps: clean } });
  return { id: fix.id, doneSteps: clean };
}

// The supplier finished every step. The invoice stays "Fix in progress" until
// QuickBooks shows it paid (then the sync marks it Resolved), or until the
// follow-up period passes and the assistant looks at it again.
export async function completeFix(db: Db, supplierId: string, fixId: string, note?: string) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId, "APPROVED");
  const now = new Date();
  const outcome = {
    mode: "manual",
    message: note?.trim() ? `Marked as done: ${note.trim()}` : "Marked as done by you.",
    executedAt: now.toISOString(),
  };

  const steps = fix.payload?.steps;
  const doneSteps = fix.payload?.doneSteps;
  const total = Array.isArray(steps) ? steps.length : 0;
  const ticked = Array.isArray(doneSteps) ? doneSteps.length : 0;
  if (ticked < total) throw new FixActionError(`Tick every step first (${ticked} of ${total} done).`, 409);

  await moveFix(db, fix.id, "APPROVED", {
    status: "EXECUTED",
    executedAt: now,
    payload: { ...(fix.payload ?? {}), outcome },
  });
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SUPPLIER_USER",
    action: "FIX_COMPLETED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber, note: note?.trim() || null },
  });

  return { id: fix.id, status: "EXECUTED" as const, outcome };
}

// The supplier said no: nothing is done, and a person takes over the invoice.
export async function rejectFix(db: Db, supplierId: string, fixId: string, reason?: string) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId, "PENDING_APPROVAL");

  await moveFix(db, fix.id, "PENDING_APPROVAL", { status: "REJECTED", error: reason ?? null });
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

// What the supplier may change on a fix before approving it.
export interface FixEdit {
  summary: string;
  steps: string[];
  email: { to: string | null; subject: string; body: string } | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Checks and tidies the edited fix. Throws a 400 error the supplier can act on.
export function validateFixEdit(input: unknown, hasEmail: boolean): FixEdit {
  const body = (input ?? {}) as Record<string, unknown>;
  const bad = (message: string) => new FixActionError(message, 400);
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

  const summary = text(body.summary);
  if (!summary) throw bad("The summary can't be empty.");
  if (summary.length > 300) throw bad("Keep the summary under 300 characters.");

  const steps = (Array.isArray(body.steps) ? body.steps : []).map(text).filter(Boolean);
  if (steps.length === 0) throw bad("Add at least one step.");
  if (steps.length > 15) throw bad("Keep it to 15 steps or fewer.");
  if (steps.some((s) => s.length > 300)) throw bad("Keep each step under 300 characters.");

  let email: FixEdit["email"] = null;
  if (hasEmail) {
    const e = (body.email ?? {}) as Record<string, unknown>;
    const to = text(e.to);
    const subject = text(e.subject);
    const emailBody = typeof e.body === "string" ? e.body.trim() : "";
    if (to && !EMAIL_RE.test(to)) throw bad("The email address doesn't look right.");
    if (!subject) throw bad("The email needs a subject.");
    if (subject.length > 200) throw bad("Keep the email subject under 200 characters.");
    if (!emailBody) throw bad("The email can't be empty.");
    if (emailBody.length > 5000) throw bad("Keep the email under 5,000 characters.");
    email = { to: to || null, subject, body: emailBody };
  }

  return { summary, steps, email };
}

// The supplier changed the wording, steps or email before approving.
// Only fixes still waiting for approval can be edited.
export async function editFix(db: Db, supplierId: string, fixId: string, input: unknown) {
  const { fix, invoiceNumber } = await loadFix(db, supplierId, fixId, "PENDING_APPROVAL");
  const payload = (fix.payload ?? {}) as Record<string, unknown>;
  const edit = validateFixEdit(input, !!payload.email);

  const editedAt = new Date().toISOString();
  const nextPayload: Record<string, unknown> = { ...payload, steps: edit.steps, editedAt };
  if (edit.email) nextPayload.email = edit.email;

  await moveFix(db, fix.id, "PENDING_APPROVAL", { summary: edit.summary, payload: nextPayload });
  await db.insert(auditLog).values({
    supplierId,
    invoiceId: fix.invoiceId,
    actor: "SUPPLIER_USER",
    action: "FIX_EDITED",
    details: { fixId: fix.id, type: fix.type, invoiceNumber },
  });

  return { id: fix.id, summary: edit.summary, payload: nextPayload };
}
