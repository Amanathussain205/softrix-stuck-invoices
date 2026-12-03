"use client";

import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import type { InvoiceSummary, InvoiceRow } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { ErrorBox, Loading, PageHeader } from "@/components/ui/States";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";

const OPEN_STATUSES = ["OVERDUE", "INVESTIGATING", "DIAGNOSED", "AWAITING_APPROVAL", "FIX_IN_PROGRESS", "NEEDS_HUMAN"] as const;

export default function DashboardPage() {
  const summary = useApi<InvoiceSummary>("/invoices/summary");
  const overdue = useApi<InvoiceRow[]>("/invoices?status=OVERDUE");

  if (summary.loading) return <Loading />;
  if (summary.error || !summary.data) return <ErrorBox message={summary.error ?? "No data"} onRetry={summary.reload} />;

  const s = summary.data.byStatus;
  const openCount = OPEN_STATUSES.reduce((n, k) => n + s[k].count, 0);
  const openTotal = OPEN_STATUSES.reduce((n, k) => n + s[k].total, 0);

  const cards = [
    { label: "Stuck invoices", value: String(openCount), hint: "Overdue and not yet resolved" },
    { label: "Money stuck", value: formatMoney(openTotal), hint: "Total of open invoices" },
    { label: "Waiting for your approval", value: String(s.AWAITING_APPROVAL.count), hint: "Fixes ready to run" },
    { label: "Recovered", value: formatMoney(s.RESOLVED.total), hint: `${s.RESOLVED.count} invoices resolved` },
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Where your overdue invoices stand right now" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <p className="text-sm text-slate-500">{c.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{c.value}</p>
            <p className="mt-1 text-xs text-slate-400">{c.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-8 mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Most overdue</h2>
        <Link href="/invoices" className="text-sm font-medium text-blue-600 hover:underline">
          View all invoices →
        </Link>
      </div>
      {overdue.data && overdue.data.length > 0 ? (
        <InvoiceTable rows={[...overdue.data].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 5)} />
      ) : (
        !overdue.loading && <p className="text-sm text-slate-500">No overdue invoices. Connect QuickBooks and run a sync.</p>
      )}
    </>
  );
}
