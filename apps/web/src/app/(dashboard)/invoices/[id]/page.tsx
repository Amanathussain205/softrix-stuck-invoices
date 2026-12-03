"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import type { EvidenceSource } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import type { EvidenceItem, InvoiceDetail } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBox, Loading } from "@/components/ui/States";

const sourceStyle: Record<EvidenceSource, { label: string; className: string }> = {
  GMAIL: { label: "Gmail", className: "bg-red-50 text-red-700" },
  ARIBA_PORTAL: { label: "Ariba", className: "bg-amber-50 text-amber-700" },
  QUICKBOOKS: { label: "QuickBooks", className: "bg-emerald-50 text-emerald-700" },
};

function EvidenceCard({ item }: { item: EvidenceItem }) {
  const s = sourceStyle[item.source];
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>
          <p className="font-medium">{item.summary}</p>
        </div>
        <span className="shrink-0 text-xs text-slate-500">{formatDateTime(item.occurredAt ?? item.capturedAt)}</span>
      </div>
      {item.excerpt && (
        <details className="mt-3 group">
          <summary className="cursor-pointer text-sm text-blue-600 hover:underline">Show message</summary>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700">
            {item.excerpt}
          </pre>
        </details>
      )}
    </Card>
  );
}

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<InvoiceDetail>(`/invoices/${id}`);

  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Invoice not found"} onRetry={reload} />;

  const facts = [
    { label: "Customer", value: data.customerName },
    { label: "Amount", value: formatMoney(data.amount, data.currency) },
    { label: "Due date", value: formatDate(data.dueDate) },
    { label: "Days overdue", value: data.status === "RESOLVED" ? "—" : String(data.daysOverdue) },
    { label: "PO number", value: data.poNumber ?? "Not linked yet" },
    { label: "Ariba invoice", value: data.aribaInvoiceId ?? "Not checked yet" },
  ];

  return (
    <>
      <Link href="/invoices" className="text-sm text-blue-600 hover:underline">
        ← All invoices
      </Link>

      <div className="mt-3 mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">Invoice #{data.invoiceNumber}</h1>
        <StatusBadge status={data.status} />
      </div>

      <Card>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {facts.map((f) => (
            <div key={f.label}>
              <dt className="text-xs uppercase tracking-wide text-slate-500">{f.label}</dt>
              <dd className="mt-1 font-medium">{f.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Evidence</h2>
      <p className="mb-4 text-sm text-slate-500">
        What the assistant found while investigating why this invoice is stuck.
      </p>
      {data.evidence.length === 0 ? (
        <EmptyState title="No evidence yet">
          Connect Gmail on the Connections page and click “Search now”. Ariba checks come next.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {data.evidence.map((item) => (
            <EvidenceCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
