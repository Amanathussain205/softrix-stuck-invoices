import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { InvoiceCause, InvoiceStatus } from "@softrix/shared";
import { Db, invoices, evidence, diagnoses, fixes, auditLog } from "@softrix/db";
import { diagnoseWithRules, RuleResult } from "./rules";
import { llmConfigFromEnv } from "./llm/client";
import { diagnoseWithLlm } from "./llm/classify";

export interface DiagnoseResult {
  supplierId: string;
  invoicesChecked: number;
  diagnosed: number;
  needsHuman: number;
  unchanged: number;
  aiUsed: number; // invoices the AI was asked about in this run
  aiErrors: number;
  aiError?: string; // last AI error message, if any
  fixesReplaced: number; // waiting fixes replaced because new evidence changed the cause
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

// Invoices that can be (re-)diagnosed. "Awaiting approval" ones only when new
// evidence has arrived since their fix was prepared; "Fix in progress" ones only
// once the follow-up period has passed.
const DIAGNOSABLE: InvoiceStatus[] = [
  "OVERDUE",
  "INVESTIGATING",
  "DIAGNOSED",
  "NEEDS_HUMAN",
  "AWAITING_APPROVAL",
  "FIX_IN_PROGRESS",
];

type Decision = RuleResult & { method: "rules" | "ai" | "person"; reason: string | null };

// Workflow step 3 (Diagnose): label every open invoice with a cause.
// Rules first (fast, free). Only when the rules are unsure is the AI asked,
// and only again when new evidence has arrived since its last answer.
export async function diagnoseInvoices(db: Db, supplierId: string): Promise<DiagnoseResult> {
  const threshold = confidenceThreshold();
  const followUpMs = followUpDays() * 24 * 60 * 60 * 1000;
  const llm = llmConfigFromEnv();
  const open = await db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), inArray(invoices.status, DIAGNOSABLE), isNull(invoices.archivedAt)));

  const result: DiagnoseResult = {
    supplierId,
    invoicesChecked: open.length,
    diagnosed: 0,
    needsHuman: 0,
    unchanged: 0,
    aiUsed: 0,
    aiErrors: 0,
    fixesReplaced: 0,
  };

  for (const inv of open) {
    const items = await db
      .select({
        id: evidence.id,
        summary: evidence.summary,
        excerpt: evidence.excerpt,
        occurredAt: evidence.occurredAt,
        capturedAt: evidence.capturedAt,
      })
      .from(evidence)
      .where(eq(evidence.invoiceId, inv.id));
    const newestEvidence = Math.max(0, ...items.map((e) => e.capturedAt.getTime()));
    const nothingNewSince = (when: Date) => newestEvidence <= when.getTime();

    const [lastFix] = await db
      .select({ id: fixes.id, status: fixes.status, diagnosisId: fixes.diagnosisId, executedAt: fixes.executedAt })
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

    // A fix is waiting for approval: look again only if new evidence arrived after it was prepared.
    let waitingFix: { id: string; cause: InvoiceCause } | null = null;
    if (inv.status === "AWAITING_APPROVAL") {
      const [basedOn] =
        lastFix?.status === "PENDING_APPROVAL" && lastFix.diagnosisId
          ? await db
              .select({ createdAt: diagnoses.createdAt, cause: diagnoses.cause })
              .from(diagnoses)
              .where(eq(diagnoses.id, lastFix.diagnosisId))
          : [];
      if (!lastFix || !basedOn || nothingNewSince(basedOn.createdAt)) {
        result.unchanged++;
        continue;
      }
      waitingFix = { id: lastFix.id, cause: basedOn.cause };
    }

    // If the supplier rejected the last fix and no new evidence has arrived since,
    // respect that decision: don't diagnose it again (which would re-propose the same fix).
    if (lastFix?.status === "REJECTED" && lastFix.diagnosisId) {
      const [rejectedOn] = await db
        .select({ createdAt: diagnoses.createdAt })
        .from(diagnoses)
        .where(eq(diagnoses.id, lastFix.diagnosisId));
      if (rejectedOn && nothingNewSince(rejectedOn.createdAt)) {
        result.unchanged++;
        continue;
      }
    }

    const [last] = await db
      .select()
      .from(diagnoses)
      .where(eq(diagnoses.invoiceId, inv.id))
      .orderBy(desc(diagnoses.createdAt))
      .limit(1);

    // The supplier confirmed or corrected the cause themselves. Keep their decision
    // until new evidence arrives. The one exception is a follow-up: a fix was done long
    // enough ago and the invoice is still unpaid, so a new fix for the same cause is prepared.
    const personDecides = last?.method === "person" && nothingNewSince(last.createdAt);
    if (personDecides && inv.status !== "FIX_IN_PROGRESS") {
      result.unchanged++;
      continue;
    }

    let d: Decision =
      personDecides && last
        ? {
            cause: last.cause,
            confidence: last.confidence,
            citedText: last.citedText,
            evidenceIds: last.evidenceIds,
            method: "person",
            reason: last.reason,
          }
        : { ...diagnoseWithRules(items), method: "rules", reason: null };
    const rulesUnsure = !personDecides && (d.cause === "UNKNOWN" || d.confidence < threshold);

    if (rulesUnsure && llm && items.length > 0) {
      if (last?.method === "ai" && nothingNewSince(last.createdAt)) {
        // Same evidence as the AI's last answer: reuse it instead of paying again.
        d = {
          cause: last.cause,
          confidence: last.confidence,
          citedText: last.citedText,
          evidenceIds: last.evidenceIds,
          method: "ai",
          reason: last.reason,
        };
      } else {
        try {
          result.aiUsed++;
          const ai = await diagnoseWithLlm(llm, items);
          if (ai.confidence > d.confidence) d = { ...ai, method: "ai", reason: ai.reason || null };
        } catch (err) {
          result.aiErrors++;
          result.aiError = err instanceof Error ? err.message : String(err);
        }
      }
    }

    const status: InvoiceStatus =
      d.cause !== "UNKNOWN" && d.confidence >= threshold ? "DIAGNOSED" : "NEEDS_HUMAN";

    // Don't write a new row if nothing changed since the last run.
    const same =
      !!last &&
      last.cause === d.cause &&
      last.confidence === d.confidence &&
      last.method === d.method &&
      sameIds(last.evidenceIds, d.evidenceIds);

    const saveDiagnosis = async () => {
      await db.insert(diagnoses).values({
        invoiceId: inv.id,
        cause: d.cause,
        confidence: d.confidence,
        citedText: d.citedText,
        evidenceIds: d.evidenceIds,
        method: d.method,
        reason: d.reason,
      });
      await db.insert(auditLog).values({
        supplierId,
        invoiceId: inv.id,
        actor: "SYSTEM",
        action: "INVOICE_DIAGNOSED",
        details: { invoiceNumber: inv.invoiceNumber, cause: d.cause, confidence: d.confidence, method: d.method },
      });
    };

    if (waitingFix) {
      if (status === "DIAGNOSED" && d.cause === waitingFix.cause) {
        // New evidence, same problem: the fix waiting for approval is still right. Keep it.
        if (!same) await saveDiagnosis();
        result.unchanged++;
        continue;
      }
      // New evidence changed the picture: the waiting fix is out of date. Replace it.
      const replaced = await db
        .update(fixes)
        .set({ status: "SUPERSEDED", error: `Replaced: new evidence changed the cause to ${d.cause}` })
        .where(and(eq(fixes.id, waitingFix.id), eq(fixes.status, "PENDING_APPROVAL")))
        .returning({ id: fixes.id });
      if (replaced.length === 0) {
        result.unchanged++; // approved or rejected meanwhile: leave it alone
        continue;
      }
      result.fixesReplaced++;
      await db.insert(auditLog).values({
        supplierId,
        invoiceId: inv.id,
        actor: "SYSTEM",
        action: "FIX_SUPERSEDED",
        details: { fixId: waitingFix.id, invoiceNumber: inv.invoiceNumber, oldCause: waitingFix.cause, newCause: d.cause },
      });
    }

    if (same && inv.status === status) {
      result.unchanged++;
      continue;
    }
    if (status === "DIAGNOSED") result.diagnosed++;
    else result.needsHuman++;

    if (!same) await saveDiagnosis();
    await db.update(invoices).set({ status }).where(eq(invoices.id, inv.id));
  }

  await db.insert(auditLog).values({
    supplierId,
    actor: "SYSTEM",
    action: "DIAGNOSE_RUN",
    details: { ...result, threshold, ai: llm ? llm.model : "off" },
  });
  return result;
}
