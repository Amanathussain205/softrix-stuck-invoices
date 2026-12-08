import type { InvoiceStatus } from "@softrix/shared";
import { Badge, type Tone } from "./Badge";

// Plain words for where an invoice is, from the supplier's point of view.
export const statusInfo: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  OVERDUE: { label: "Overdue", tone: "bad" },
  INVESTIGATING: { label: "Checking", tone: "neutral" },
  DIAGNOSED: { label: "Cause found", tone: "violet" },
  AWAITING_APPROVAL: { label: "Waiting for you", tone: "info" },
  FIX_IN_PROGRESS: { label: "Fix under way", tone: "violet" },
  RESOLVED: { label: "Paid", tone: "ok" },
  NEEDS_HUMAN: { label: "Needs a person", tone: "warn" },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const s = statusInfo[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}
