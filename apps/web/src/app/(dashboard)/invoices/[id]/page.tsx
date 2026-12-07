"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import type { EvidenceSource } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import type { DiagnosisInfo, EvidenceItem, InvoiceDetail } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CauseBadge, causeInfo } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, Loading } from "@/components/ui/States";

const sourceStyle: Record<EvidenceSource, { label: string; className: string }> = {
  GMAIL: { label: "Gmail", className: "bg-red-50 text-red-700" },
  ARIBA_PORTAL: { label: "Ariba", className: "bg-amber-50 text-amber-700" },
  QUICKBOOKS: { label: "QuickBooks", className: "bg-emerald-50 text-emerald-700" },
};

function EvidenceCard({ item, cited }: { item: EvidenceItem; cited: boolean }) {
  const s = sourceStyle[item.source];
  return (
    <Card className={cited ? "ring-2 ring-violet-200" : ""}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>
          <p className="font-medium">{item.summary}</p>
          {cited && (
            <span className="mt-0.5 shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
              Used in diagnosis
            </span>
          )}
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

function DiagnosisCard({ diagnosis }: { diagnosis: DiagnosisInfo | null }) {
  if (!diagnosis) {
    return (
      <EmptyState title="Not diagnosed yet">
        Go to the Invoices page and click “Diagnose now” after the evidence has been collected.
      </EmptyState>
    );
  }

  const percent = Math.round(diagnosis.confidence * 100);
  const confident = diagnosis.cause !== "UNKNOWN" && diagnosis.confidence >= diagnosis.threshold;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CauseBadge cause={diagnosis.cause} />
          <p className="text-sm text-slate-600">{causeInfo[diagnosis.cause].explain}</p>
        </div>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          <span
            className={`rounded-full px-2 py-0.5 font-medium ${
              diagnosis.method === "ai" ? "bg-fuchsia-50 text-fuchsia-700" : "bg-slate-100 text-slate-600"
            }`}
            title={diagnosis.method === "ai" ? "The rules were unsure, so an AI model read the evidence" : "Decided by fixed rules"}
          >
            {diagnosis.method === "ai" ? "AI" : "Rules"}
          </span>
          Diagnosed {formatDateTime(diagnosis.createdAt)}
        </span>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Confidence</span>
          <span className="font-medium text-slate-700">{percent}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full ${confident ? "bg-violet-500" : "bg-slate-400"}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        {!confident && (
          <p className="mt-2 text-sm text-amber-700">
            Below {Math.round(diagnosis.threshold * 100)}% — a person should check this invoice before any fix is prepared.
          </p>
        )}
      </div>

      {diagnosis.reason && <p className="mt-3 text-sm text-slate-700">{diagnosis.reason}</p>}

      {diagnosis.citedText.length > 0 && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Why we think so</p>
          <ul className="mt-2 space-y-2">
            {diagnosis.citedText.map((text, i) => (
              <li key={i} className="border-l-4 border-violet-300 bg-violet-50/50 px-3 py-2 text-sm italic text-slate-700">
                “{text}”
              </li>
            ))}
          </ul>
        </div>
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
  const cited = new Set(data.diagnosis?.evidenceIds ?? []);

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

      <h2 className="mt-8 mb-3 text-lg font-semibold">Diagnosis</h2>
      <p className="mb-4 text-sm text-slate-500">Why the assistant thinks this invoice is stuck.</p>
      <DiagnosisCard diagnosis={data.diagnosis} />

      <h2 className="mt-8 mb-3 text-lg font-semibold">Fixes</h2>
      {data.fixes.length === 0 ? (
        <p className="text-sm text-slate-500">
          No fix prepared yet. Fixes are prepared for diagnosed invoices from the{" "}
          <Link href="/approvals" className="text-blue-600 hover:underline">
            Approvals
          </Link>{" "}
          page.
        </p>
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {data.fixes.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-medium">{f.summary}</p>
                  <p className="text-xs text-slate-500">
                    {humanize(f.type)} · prepared {formatDateTime(f.createdAt)}
                  </p>
                </div>
                <Link href="/approvals" className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200">
                  {humanize(f.status)}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <h2 className="mt-8 mb-3 text-lg font-semibold">Evidence</h2>
      <p className="mb-4 text-sm text-slate-500">
        What the assistant found while investigating why this invoice is stuck.
      </p>
      {data.evidence.length === 0 ? (
        <EmptyState title="No evidence yet">
          Connect Gmail and click “Search now”, or click “Check now” on the Ariba card (Connections page).
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {data.evidence.map((item) => (
            <EvidenceCard key={item.id} item={item} cited={cited.has(item.id)} />
          ))}
        </div>
      )}
    </>
  );
}
