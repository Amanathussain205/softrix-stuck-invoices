import type { InvoiceCause } from "@softrix/shared";
import { Badge, type Tone } from "./Badge";

// Plain-English name, colour and explanation for each cause.
export const causeInfo: Record<InvoiceCause, { label: string; tone: Tone; explain: string }> = {
  NOT_IN_ARIBA: {
    label: "Not in Ariba",
    tone: "warn",
    explain: "The invoice is in QuickBooks but the buyer never received it in Ariba.",
  },
  REJECTED_IN_ARIBA: {
    label: "Rejected",
    tone: "bad",
    explain: "The buyer rejected the invoice, for example for a wrong or missing PO number.",
  },
  MISSING_DOCUMENT: {
    label: "Missing document",
    tone: "warn",
    explain: "The buyer is waiting for a document, such as a W-9, before they can pay.",
  },
  PENDING_APPROVAL: {
    label: "Pending approval",
    tone: "info",
    explain: "The invoice is sitting with an approver on the buyer's side.",
  },
  APPROVED_NOT_PAID: {
    label: "Approved, not paid",
    tone: "violet",
    explain: "The buyer approved the invoice, but the money hasn't arrived yet.",
  },
  DISPUTED: {
    label: "Disputed",
    tone: "bad",
    explain: "The buyer has the invoice but questions or disagrees with it (amount, hours, quality).",
  },
  UNKNOWN: {
    label: "Unknown",
    tone: "neutral",
    explain: "Not enough information yet. A person needs to look at this one.",
  },
};

// "…from PENDING_APPROVAL to MISSING_DOCUMENT" → "…from “Pending approval” to “Missing document”"
export function readableCauses(text: string): string {
  return text.replace(/\b[A-Z][A-Z_]{3,}\b/g, (code) =>
    code in causeInfo ? `“${causeInfo[code as InvoiceCause].label}”` : code,
  );
}

export function CauseBadge({ cause }: { cause: InvoiceCause | null }) {
  if (!cause) return <span className="text-xs text-ink-3">Not diagnosed</span>;
  const info = causeInfo[cause];
  return <Badge tone={info.tone}>{info.label}</Badge>;
}
