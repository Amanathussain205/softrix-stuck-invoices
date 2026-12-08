import { and, desc, eq } from "drizzle-orm";
import { INVOICE_CAUSES, InvoiceCause } from "@softrix/shared";
import { Db, invoices, evidence, diagnoses, fixes, auditLog } from "@softrix/db";

// An error the user caused (unknown invoice, wrong moment), not a server failure.
// `status` is the HTTP status the API should answer with.
export class CauseActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CauseActionError";
  }
}

export function isInvoiceCause(value: unknown): value is InvoiceCause {
  return typeof value === "string" && (INVOICE_CAUSES as readonly string[]).includes(value);
}

export interface SetCauseResult {
  invoiceId: string;
  cause: InvoiceCause;
  action: "confirmed" | "corrected";
  fixReplaced: boolean; // a fix waiting for approval was for the old cause and got replaced
}

// The supplier says "yes, that's right" (same cause) or "no, it's actually X" (new cause).
// Their answer is saved as a diagnosis with full confidence, so a fix can be prepared for it.
export async function setCauseByPerson(
  db: Db,
  supplierId: string,
  invoiceId: string,
  cause: InvoiceCause,
): Promise<SetCauseResult> {
  const [inv] = await db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.supplierId, supplierId)));
  if (!inv) throw new CauseActionError("Invoice not found", 404);
  if (inv.status === "RESOLVED") throw new CauseActionError("This invoice is already paid.", 409);
  if (inv.status === "FIX_IN_PROGRESS") {
    throw new CauseActionError("A fix for this invoice is on your to-do list. Finish it first.", 409);
  }

  const [last] = await db
    .select()
    .from(diagnoses)
    .where(eq(diagnoses.invoiceId, inv.id))
    .orderBy(desc(diagnoses.createdAt))
    .limit(1);
  const action: SetCauseResult["action"] = last && last.cause === cause ? "confirmed" : "corrected";

  const allEvidence = await db.select({ id: evidence.id }).from(evidence).where(eq(evidence.invoiceId, inv.id));

  const [saved] = await db
    .insert(diagnoses)
    .values({
      invoiceId: inv.id,
      cause,
      confidence: 1,
      // Confirming keeps the quotes that support the cause; a correction has none of its own.
      citedText: action === "confirmed" ? last!.citedText : [],
      evidenceIds: action === "confirmed" ? last!.evidenceIds : allEvidence.map((e) => e.id),
      method: "person",
      reason:
        action === "confirmed"
          ? "You confirmed this cause."
          : last
            ? `You changed the cause from ${last.cause} to ${cause}.`
            : `You set the cause to ${cause}.`,
    })
    .returning({ id: diagnoses.id });

  // A fix waiting for approval: keep it if it is for the same cause, otherwise replace it.
  let fixReplaced = false;
  let keptWaitingFix = false;
  const [waiting] = await db
    .select({ id: fixes.id, cause: diagnoses.cause })
    .from(fixes)
    .leftJoin(diagnoses, eq(fixes.diagnosisId, diagnoses.id))
    .where(and(eq(fixes.invoiceId, inv.id), eq(fixes.status, "PENDING_APPROVAL")))
    .limit(1);
  if (waiting) {
    if (waiting.cause === cause) {
      await db.update(fixes).set({ diagnosisId: saved.id }).where(eq(fixes.id, waiting.id));
      keptWaitingFix = true;
    } else {
      await db
        .update(fixes)
        .set({ status: "SUPERSEDED", error: `Replaced: you changed the cause to ${cause}` })
        .where(and(eq(fixes.id, waiting.id), eq(fixes.status, "PENDING_APPROVAL")));
      fixReplaced = true;
      await db.insert(auditLog).values({
        supplierId,
        invoiceId: inv.id,
        actor: "SUPPLIER_USER",
        action: "FIX_SUPERSEDED",
        details: { fixId: waiting.id, invoiceNumber: inv.invoiceNumber, oldCause: waiting.cause, newCause: cause },
      });
    }
  }

  const status = keptWaitingFix ? "AWAITING_APPROVAL" : cause === "UNKNOWN" ? "NEEDS_HUMAN" : "DIAGNOSED";
  await db.update(invoices).set({ status }).where(eq(invoices.id, inv.id));

  await db.insert(auditLog).values({
    supplierId,
    invoiceId: inv.id,
    actor: "SUPPLIER_USER",
    action: action === "confirmed" ? "CAUSE_CONFIRMED" : "CAUSE_CORRECTED",
    details: { invoiceNumber: inv.invoiceNumber, cause, oldCause: last?.cause ?? null },
  });

  return { invoiceId: inv.id, cause, action, fixReplaced };
}
