import { and, desc, eq, inArray } from "drizzle-orm";
import { InvoiceStatus } from "@softrix/shared";
import { Db, invoices, evidence, diagnoses, fixes, auditLog } from "@softrix/db";
import { diagnoseWithRules } from "./rules";

export interface DiagnoseResult {
  supplierId: string;
  invoicesChecked: number;
  diagnosed: number;
  needsHuman: number;
  unchanged: number;
}

// Below this confidence, a person has to look at the invoice.
export function confidenceThreshold(): number {
  const value = Number(process.env.DIAGNOSIS_CONFIDENCE_THRESHOLD ?? 0.75);
  return Number.isFinite(value) ? value : 0.75;
}

// Days to wait after a fix is marked done before looking at a still-unpaid invoice again.
export function followUpDays(): number {
  const value = Number(process.env.FIX_FOLLOW_UP_DAYS ?? 7);
  return Number.isFinite(value) && value >= 0 ? value : 7;
}

function sameIds(a: string[], b: string[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

// Only these invoices can be (re-)diagnosed. Invoices waiting for approval are
// left alone; "Fix in progress" ones only once the follow-up period has passed.
const DIAGNOSABLE: InvoiceStatus[] = ["OVERDUE", "INVESTIGATING", "DIAGNOSED", "NEEDS_HUMAN", "FIX_IN_PROGRESS"];

// Workflow step 3 (Diagnose): label every open invoice with a cause.
export async function diagnoseInvoices(db: Db, supplierId: string): Promise<DiagnoseResult> {
  const threshold = confidenceThreshold();
  const followUpMs = followUpDays() * 24 * 60 * 60 * 1000;
  const open = await db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), inArray(invoices.status, DIAGNOSABLE)));

  const result: DiagnoseResult = {
    supplierId,
    invoicesChecked: open.length,
    diagnosed: 0,
    needsHuman: 0,
    unchanged: 0,
  };

  for (const inv of open) {
    const items = await db
      .select({ id: evidence.id, summary: evidence.summary, excerpt: evidence.excerpt, occurredAt: evidence.occurredAt })
      .from(evidence)
      .where(eq(evidence.invoiceId, inv.id));

    const d = diagnoseWithRules(items);

    const [lastFix] = await db
      .select({ status: fixes.status, diagnosisId: fixes.diagnosisId, executedAt: fixes.executedAt })
      .from(fixes)
      .where(eq(fixes.invoiceId, inv.id))
      .orderBy(desc(fixes.createdAt))
      .limit(1);

    // A fix is still being worked on, or was done recently: give it time to work.
    if (inv.status === "FIX_IN_PROGRESS") {
      const doneLongAgo =
        lastFix?.status === "EXECUTED" &&
        !!lastFix.executedAt &&
        Date.now() - lastFix.executedAt.getTime() >= followUpMs;
      if (!doneLongAgo) {
        result.unchanged++;
        continue;
      }
    }

    // If the supplier rejected the last fix and no new evidence has arrived since,
    // respect that decision: don't diagnose it again (which would re-propose the same fix).
    if (lastFix?.status === "REJECTED" && lastFix.diagnosisId) {
      const [rejectedOn] = await db
        .select({ evidenceIds: diagnoses.evidenceIds })
        .from(diagnoses)
        .where(eq(diagnoses.id, lastFix.diagnosisId));
      if (rejectedOn && sameIds(rejectedOn.evidenceIds, d.evidenceIds)) {
        result.unchanged++;
        continue;
      }
    }

    const status: InvoiceStatus =
      d.cause !== "UNKNOWN" && d.confidence >= threshold ? "DIAGNOSED" : "NEEDS_HUMAN";
    if (status === "DIAGNOSED") result.diagnosed++;
    else result.needsHuman++;

    // Don't write a new row if nothing changed since the last run.
    const [last] = await db
      .select()
      .from(diagnoses)
      .where(eq(diagnoses.invoiceId, inv.id))
      .orderBy(desc(diagnoses.createdAt))
      .limit(1);
    const same =
      !!last &&
      last.cause === d.cause &&
      last.confidence === d.confidence &&
      sameIds(last.evidenceIds, d.evidenceIds);

    if (same && inv.status === status) {
      result.unchanged++;
      continue;
    }

    if (!same) {
      await db.insert(diagnoses).values({
        invoiceId: inv.id,
        cause: d.cause,
        confidence: d.confidence,
        citedText: d.citedText,
        evidenceIds: d.evidenceIds,
      });
      await db.insert(auditLog).values({
        supplierId,
        invoiceId: inv.id,
        actor: "SYSTEM",
        action: "INVOICE_DIAGNOSED",
        details: { invoiceNumber: inv.invoiceNumber, cause: d.cause, confidence: d.confidence, method: "rules" },
      });
    }
    await db.update(invoices).set({ status }).where(eq(invoices.id, inv.id));
  }

  await db.insert(auditLog).values({
    supplierId,
    actor: "SYSTEM",
    action: "DIAGNOSE_RUN",
    details: { ...result, threshold },
  });
  return result;
}
