"use client";

import { useState } from "react";
import { INVOICE_STATUSES, InvoiceStatus } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import type { InvoiceRow } from "@/lib/api";
import { humanize } from "@/lib/format";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

export default function InvoicesPage() {
  const [status, setStatus] = useState<InvoiceStatus | "ALL">("ALL");
  const path = status === "ALL" ? "/invoices" : `/invoices?status=${status}`;
  const { data, error, loading, reload } = useApi<InvoiceRow[]>(path);

  return (
    <>
      <PageHeader title="Invoices" subtitle="Overdue invoices found in QuickBooks, oldest due date first" />

      <div className="mb-4 flex flex-wrap gap-2">
        {(["ALL", ...INVOICE_STATUSES] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
              status === s ? "bg-blue-600 text-white ring-blue-600" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            {s === "ALL" ? "All" : humanize(s)}
          </button>
        ))}
      </div>

      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState title="No invoices here">Connect QuickBooks on the Connections page and click “Sync now”.</EmptyState>
      )}
      {data && data.length > 0 && <InvoiceTable rows={data} />}
    </>
  );
}
