"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { INVOICE_CAUSES, type EvidenceSource, type InvoiceCause, type InvoiceStatus } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type DiagnosisInfo, type EvidenceItem, type InvoiceDetail, type SetCauseResult } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CauseBadge, causeInfo, readableCauses } from "@/components/ui/CauseBadge";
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

// Same words as the Approvals page.
function fixStatusLabel(status: string, error: string | null): string {
  if (status === "SUPERSEDED") return error?.startsWith("Not needed") ? "Not needed (paid)" : "Replaced";
  const labels: Record<string, string> = {
    PENDING_APPROVAL: "Waiting for approval",
    APPROVED: "To do",
    EXECUTED: "Done",
    REJECTED: "Rejected",
    FAILED: "Failed",
  };
  return labels[status] ?? humanize(status);
}

const methodBadge: Record<DiagnosisInfo["method"], { label: string; className: string; title: string }> = {
  rules: { label: "Rules", className: "bg-slate-100 text-slate-600", title: "Decided by fixed rules" },
  ai: {
    label: "AI",
    className: "bg-fuchsia-50 text-fuchsia-700",
    title: "The rules were unsure, so an AI model read the evidence",
  },
  person: { label: "You", className: "bg-emerald-50 text-emerald-700", title: "You confirmed or chose this cause" },
};

// "Is this right?" — confirm the cause, or pick the right one.
function CauseControls({
  invoiceId,
  status,
  diagnosis,
  onChanged,
}: {
  invoiceId: string;
  status: InvoiceStatus;
  diagnosis: DiagnosisInfo | null;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<InvoiceCause>(diagnosis?.cause ?? "UNKNOWN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (status === "RESOLVED") return null;
  if (status === "FIX_IN_PROGRESS") {
    return (
      <p className="mt-4 text-xs text-slate-500">
        A fix for this invoice is on your to-do list, so the cause can't be changed until it's done.
      </p>
    );
  }

  async function save(cause: InvoiceCause) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const r = await apiFetch<SetCauseResult>(`/invoices/${invoiceId}/cause`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cause }),
      });
      const parts = [r.action === "confirmed" ? "Cause confirmed." : `Cause changed to “${causeInfo[r.cause].label}”.`];
      if (r.fixReplaced) parts.push("The fix that was waiting for the old cause was replaced.");
      if (r.fixPrepared) parts.push("A new fix is waiting for you on the Approvals page.");
      if (r.cause === "UNKNOWN") parts.push("A person needs to look at this invoice.");
      setEditing(false);
      await onChanged();
      setMessage(parts.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const confirmedByYou = diagnosis?.method === "person";

  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      {!editing ? (
        <div className="flex flex-wrap items-center gap-3">
          {diagnosis && !confirmedByYou && (
            <>
              <p className="text-sm text-slate-600">Is this right?</p>
              <Button onClick={() => save(diagnosis.cause)} disabled={busy}>
                {busy ? "Saving…" : "Yes, confirm"}
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              setChoice(diagnosis?.cause ?? "UNKNOWN");
              setMessage(null);
              setError(null);
              setEditing(true);
            }}
            disabled={busy}
          >
            {diagnosis ? (confirmedByYou ? "Change cause" : "No, change it") : "Set the cause yourself"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium">What is the real reason this invoice is stuck?</p>
          <div className="space-y-2">
            {INVOICE_CAUSES.map((c) => (
              <label key={c} className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`cause-${invoiceId}`}
                  className="mt-1 accent-blue-600"
                  checked={choice === c}
                  onChange={() => setChoice(c)}
                />
                <span>
                  <span className="font-medium">{causeInfo[c].label}</span>
                  <span className="text-slate-500"> — {causeInfo[c].explain}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => save(choice)} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {message && <p className="mt-3 text-sm text-emerald-700">{message}</p>}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}

function DiagnosisCard({
  invoiceId,
  status,
  diagnosis,
  onChanged,
}: {
  invoiceId: string;
  status: InvoiceStatus;
  diagnosis: DiagnosisInfo | null;
  onChanged: () => Promise<void>;
}) {
  if (!diagnosis) {
    return (
      <Card>
        <p className="font-medium">Not diagnosed yet</p>
        <p className="mt-1 text-sm text-slate-500">
          Click “Diagnose now” on the Invoices page after the evidence has been collected, or set the cause yourself if
          you already know it.
        </p>
        <CauseControls invoiceId={invoiceId} status={status} diagnosis={null} onChanged={onChanged} />
      </Card>
    );
  }
  const badge = methodBadge[diagnosis.method];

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
          <span className={`rounded-full px-2 py-0.5 font-medium ${badge.className}`} title={badge.title}>
            {badge.label}
          </span>
          {diagnosis.method === "person" ? "Set" : "Diagnosed"} {formatDateTime(diagnosis.createdAt)}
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

      {diagnosis.reason && <p className="mt-3 text-sm text-slate-700">{readableCauses(diagnosis.reason)}</p>}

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

      <CauseControls invoiceId={invoiceId} status={status} diagnosis={diagnosis} onChanged={onChanged} />
    </Card>
  );
}

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<InvoiceDetail>(`/invoices/${id}`);

  if (loading && !data) return <Loading />;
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
      <DiagnosisCard invoiceId={data.id} status={data.status} diagnosis={data.diagnosis} onChanged={reload} />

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
                  {fixStatusLabel(f.status, f.error)}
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
