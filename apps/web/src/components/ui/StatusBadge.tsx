import type { InvoiceStatus } from "@softrix/shared";
import { humanize } from "@/lib/format";

const colors: Record<InvoiceStatus, string> = {
  OVERDUE: "bg-red-50 text-red-700 ring-red-200",
  INVESTIGATING: "bg-amber-50 text-amber-700 ring-amber-200",
  DIAGNOSED: "bg-violet-50 text-violet-700 ring-violet-200",
  AWAITING_APPROVAL: "bg-blue-50 text-blue-700 ring-blue-200",
  FIX_IN_PROGRESS: "bg-sky-50 text-sky-700 ring-sky-200",
  RESOLVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  NEEDS_HUMAN: "bg-slate-100 text-slate-700 ring-slate-300",
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${colors[status]}`}>
      {humanize(status)}
    </span>
  );
}
