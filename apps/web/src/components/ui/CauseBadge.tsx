import type { InvoiceCause } from "@softrix/shared";

// Plain-English name and colour for each cause.
export const causeInfo: Record<InvoiceCause, { label: string; className: string; explain: string }> = {
  NOT_IN_ARIBA: {
    label: "Not in Ariba",
    className: "bg-orange-50 text-orange-700 ring-orange-200",
    explain: "The invoice is in QuickBooks but the buyer never received it in Ariba.",
  },
  REJECTED_IN_ARIBA: {
    label: "Rejected",
    className: "bg-red-50 text-red-700 ring-red-200",
    explain: "The buyer rejected the invoice (for example a wrong or missing PO number).",
  },
  MISSING_DOCUMENT: {
    label: "Missing document",
    className: "bg-amber-50 text-amber-700 ring-amber-200",
    explain: "The buyer is waiting for a document, such as a W-9, before they can pay.",
  },
  PENDING_APPROVAL: {
    label: "Pending approval",
    className: "bg-blue-50 text-blue-700 ring-blue-200",
    explain: "The invoice is sitting with an approver on the buyer's side.",
  },
  APPROVED_NOT_PAID: {
    label: "Approved, not paid",
    className: "bg-violet-50 text-violet-700 ring-violet-200",
    explain: "The buyer approved the invoice, but the money hasn't arrived yet.",
  },
  DISPUTED: {
    label: "Disputed",
    className: "bg-rose-50 text-rose-700 ring-rose-200",
    explain: "The buyer has the invoice but questions or disagrees with it (amount, hours, quality).",
  },
  UNKNOWN: {
    label: "Unknown",
    className: "bg-slate-100 text-slate-600 ring-slate-300",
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
  if (!cause) return <span className="text-xs text-slate-400">Not diagnosed</span>;
  const info = causeInfo[cause];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${info.className}`}>
      {info.label}
    </span>
  );
}
