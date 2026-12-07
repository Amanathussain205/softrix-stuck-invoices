"use client";

import { useRouter } from "next/navigation";
import type { InvoiceRow } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CauseBadge } from "@/components/ui/CauseBadge";

export function InvoiceTable({ rows }: { rows: InvoiceRow[] }) {
  const router = useRouter();

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">Invoice</th>
            <th className="px-4 py-3 font-medium">Customer</th>
            <th className="px-4 py-3 text-right font-medium">Amount</th>
            <th className="px-4 py-3 font-medium">Due date</th>
            <th className="px-4 py-3 text-right font-medium">Days overdue</th>
            <th className="px-4 py-3 font-medium">Cause</th>
            <th className="px-4 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={() => router.push(`/invoices/${row.id}`)}
              className="cursor-pointer hover:bg-slate-50"
            >
              <td className="px-4 py-3 font-medium text-blue-700">#{row.invoiceNumber}</td>
              <td className="px-4 py-3">{row.customerName}</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(row.amount, row.currency)}</td>
              <td className="px-4 py-3">{formatDate(row.dueDate)}</td>
              <td className={`px-4 py-3 text-right tabular-nums ${row.daysOverdue > 60 ? "font-semibold text-red-600" : ""}`}>
                {row.status === "RESOLVED" ? "—" : row.daysOverdue}
              </td>
              <td className="px-4 py-3">
                <CauseBadge cause={row.cause} />
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
