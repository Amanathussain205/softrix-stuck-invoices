"use client";

import { useState } from "react";
import { INVOICE_STATUSES, InvoiceStatus } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type DiagnoseResult, type InvoiceRow } from "@/lib/api";
import { humanize } from "@/lib/format";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

export default function InvoicesPage() {
  const [status, setStatus] = useState<InvoiceStatus | "ALL">("ALL");
  const path = status === "ALL" ? "/invoices" : `/invoices?status=${status}`;
  const { data, error, loading, reload } = useApi<InvoiceRow[]>(path);

  const [diagnosing, setDiagnosing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function diagnoseNow() {
    setDiagnosing(true);
    setMessage(null);
    try {
      const r = await apiFetch<DiagnoseResult>("/invoices/diagnose", { method: "POST" });
      const ai = r.aiUsed > 0 ? ` AI asked about ${r.aiUsed}.` : "";
      const aiErr = r.aiErrors > 0 ? ` ${r.aiErrors} AI errors: ${r.aiError}` : "";
      setMessage(
        `Checked ${r.invoicesChecked} invoices: ${r.diagnosed} diagnosed, ${r.needsHuman} need a person, ${r.unchanged} unchanged.${ai}${aiErr}`,
      );
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Diagnose failed");
    } finally {
      setDiagnosing(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="Overdue invoices found in QuickBooks, oldest due date first"
        action={
          <Button onClick={diagnoseNow} disabled={diagnosing}>
            {diagnosing ? "Diagnosing…" : "Diagnose now"}
          </Button>
        }
      />

      {message && <p className="mb-4 rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-800">{message}</p>}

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
