"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { InvoiceRow } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CauseBadge } from "@/components/ui/CauseBadge";
import { Icon } from "@/components/ui/Icon";

export type SortKey = "dueDate" | "amount" | "daysOverdue" | "customerName";

function Overdue({ row }: { row: InvoiceRow }) {
  if (row.status === "RESOLVED") return <span className="text-ink-3">Paid</span>;
  const tone = row.daysOverdue > 60 ? "text-bad font-semibold" : row.daysOverdue > 30 ? "text-warn font-medium" : "text-ink";
  return <span className={`num ${tone}`}>{row.daysOverdue} days</span>;
}

function SortHeader({
  label,
  k,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  k: SortKey;
  sort?: { key: SortKey; desc: boolean };
  onSort?: (k: SortKey) => void;
  align?: "left" | "right";
}) {
  const active = sort?.key === k;
  if (!onSort) return <th className={`px-4 py-3 font-medium ${align === "right" ? "text-right" : ""}`}>{label}</th>;
  return (
    <th
      className={`px-4 py-3 font-medium ${align === "right" ? "text-right" : ""}`}
      aria-sort={active ? (sort!.desc ? "descending" : "ascending") : "none"}
    >
      <button
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 rounded hover:text-ink ${active ? "text-ink" : ""}`}
      >
        {label}
        <Icon name="chevronDown" size={13} className={`transition-transform ${active ? "" : "opacity-0"} ${active && !sort!.desc ? "rotate-180" : ""}`} />
      </button>
    </th>
  );
}

// Desktop: a table you can sort. Phones: one card per invoice.
export function InvoiceTable({
  rows,
  sort,
  onSort,
  enterRows = false,
}: {
  rows: InvoiceRow[];
  sort?: { key: SortKey; desc: boolean };
  onSort?: (k: SortKey) => void;
  enterRows?: boolean; // mark rows for a page entrance (dashboard)
}) {
  const enter = enterRows ? { "data-enter": "row" } : {};
  const router = useRouter();

  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-surface-2 text-xs text-ink-2">
            <tr>
              <th className="px-4 py-3 font-medium">Invoice</th>
              <SortHeader label="Customer" k="customerName" sort={sort} onSort={onSort} />
              <SortHeader label="Amount" k="amount" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Due" k="dueDate" sort={sort} onSort={onSort} />
              <SortHeader label="Overdue" k="daysOverdue" sort={sort} onSort={onSort} align="right" />
              <th className="px-4 py-3 font-medium">Cause</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr
                key={row.id}
                {...enter}
                onClick={() => router.push(`/invoices/${row.id}`)}
                className="cursor-pointer transition-colors hover:bg-surface-2"
              >
                <td className="px-4 py-3">
                  <Link
                    href={`/invoices/${row.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="num font-semibold text-ink underline-offset-4 hover:underline"
                  >
                    {row.invoiceNumber}
                  </Link>
                </td>
                <td className="max-w-[14rem] truncate px-4 py-3 text-ink-2">{row.customerName}</td>
                <td className="num px-4 py-3 text-right font-medium">{formatMoney(row.amount, row.currency)}</td>
                <td className="num whitespace-nowrap px-4 py-3 text-ink-2">{formatDate(row.dueDate)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <Overdue row={row} />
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

      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id} {...enter}>
            <Link
              href={`/invoices/${row.id}`}
              className="block rounded-2xl border border-line bg-surface p-4 shadow-card active:bg-surface-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="num font-semibold">{row.invoiceNumber}</p>
                  <p className="truncate text-sm text-ink-2">{row.customerName}</p>
                </div>
                <p className="num shrink-0 font-semibold">{formatMoney(row.amount, row.currency)}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge status={row.status} />
                <CauseBadge cause={row.cause} />
                <span className="ml-auto">
                  <Overdue row={row} />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
