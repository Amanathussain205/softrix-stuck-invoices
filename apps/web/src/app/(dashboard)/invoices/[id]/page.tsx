"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { INVOICE_CAUSES, type EvidenceSource, type InvoiceCause, type InvoiceStatus } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import { apiFetch, type DiagnosisInfo, type EvidenceItem, type InvoiceDetail, type SetCauseResult } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { causeInfo, readableCauses } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, Loading, SectionTitle } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";

const sourceInfo: Record<EvidenceSource, { label: string; tone: Tone }> = {
  GMAIL: { label: "Gmail", tone: "bad" },
  ARIBA_PORTAL: { label: "Ariba", tone: "warn" },
  QUICKBOOKS: { label: "QuickBooks", tone: "ok" },
};

// Same words as the Approvals page.
function fixStatus(status: string, error: string | null): { label: string; tone: Tone } {
  if (status === "SUPERSEDED") return error?.startsWith("Not needed") ? { label: "Not needed (paid)", tone: "ok" } : { label: "Replaced", tone: "neutral" };
  const map: Record<string, { label: string; tone: Tone }> = {
    PENDING_APPROVAL: { label: "Waiting for approval", tone: "info" },
    APPROVED: { label: "To do", tone: "warn" },
    EXECUTED: { label: "Done", tone: "ok" },
    REJECTED: { label: "Rejected", tone: "neutral" },
    FAILED: { label: "Failed", tone: "bad" },
  };
  return map[status] ?? { label: humanize(status), tone: "neutral" };
}

const methodBadge: Record<DiagnosisInfo["method"], { label: string; tone: Tone; title: string }> = {
  rules: { label: "Decided by rules", tone: "neutral", title: "Fixed rules matched the evidence" },
  ai: { label: "Decided by AI", tone: "violet", title: "The rules were unsure, so an AI model read the evidence" },
  person: { label: "Set by you", tone: "ok", title: "You confirmed or chose this cause" },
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
  const toast = useToast();

  if (status === "RESOLVED") return null;
  if (status === "FIX_IN_PROGRESS") {
    return (
      <p className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-sm text-ink-2">
        <Icon name="info" size={16} className="text-ink-3" />
        A fix for this invoice is on your to-do list, so the cause can't change until it's done.
      </p>
    );
  }

  async function save(cause: InvoiceCause) {
    setBusy(true);
    try {
      const r = await apiFetch<SetCauseResult>(`/invoices/${invoiceId}/cause`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cause }),
      });
      const notes: string[] = [];
      if (r.fixReplaced) notes.push("The fix for the old cause was replaced.");
      if (r.fixPrepared) notes.push("A new fix is waiting on the Approvals page.");
      if (r.cause === "UNKNOWN") notes.push("A person needs to look at this invoice.");
      toast.success(r.action === "confirmed" ? "Cause confirmed" : `Cause changed to “${causeInfo[r.cause].label}”`, notes.join(" "));
      setEditing(false);
      await onChanged();
      announceChange();
    } catch (err) {
      toast.error("Couldn't save the cause", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  const byYou = diagnosis?.method === "person";

  if (!editing) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {diagnosis && !byYou && (
          <>
            <p className="mr-1 text-sm text-ink-2">Is this right?</p>
            <Button size="sm" icon="check" onClick={() => save(diagnosis.cause)} loading={busy}>
              Yes, confirm
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="secondary"
          icon="edit"
          disabled={busy}
          onClick={() => {
            setChoice(diagnosis?.cause ?? "UNKNOWN");
            setEditing(true);
          }}
        >
          {diagnosis ? (byYou ? "Change cause" : "No, change it") : "Set the cause yourself"}
        </Button>
      </div>
    );
  }

  return (
    <fieldset className="mt-5 border-t border-line pt-4">
      <legend className="sr-only">Cause</legend>
      <p className="text-sm font-medium">What is the real reason this invoice is stuck?</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {INVOICE_CAUSES.map((c) => (
          <label
            key={c}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm transition-colors ${
              choice === c ? "border-focus bg-info-bg" : "border-line hover:bg-surface-2"
            }`}
          >
            <input
              type="radio"
              name={`cause-${invoiceId}`}
              className="mt-0.5 accent-[var(--focus)]"
              checked={choice === c}
              onChange={() => setChoice(c)}
            />
            <span>
              <span className="block font-medium">{causeInfo[c].label}</span>
              <span className="block text-ink-2">{causeInfo[c].explain}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => save(choice)} loading={busy}>
          Save cause
        </Button>
        <Button variant="secondary" onClick={() => setEditing(false)} disabled={busy}>
          Cancel
        </Button>
      </div>
    </fieldset>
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
        <p className="mt-1 text-sm text-ink-2">
          Run “Diagnose now” on the Invoices page once evidence has been collected, or set the cause yourself if you
          already know it.
        </p>
        <CauseControls invoiceId={invoiceId} status={status} diagnosis={null} onChanged={onChanged} />
      </Card>
    );
  }

  const percent = Math.round(diagnosis.confidence * 100);
  const confident = diagnosis.cause !== "UNKNOWN" && diagnosis.confidence >= diagnosis.threshold;
  const m = methodBadge[diagnosis.method];

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-semibold">{causeInfo[diagnosis.cause].label}</p>
          <p className="mt-1 text-sm text-ink-2">{causeInfo[diagnosis.cause].explain}</p>
        </div>
        <Badge tone={m.tone} title={m.title}>
          {m.label}
        </Badge>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-bg">
          <div className={`h-full rounded-full ${confident ? "bg-ok" : "bg-warn"}`} style={{ width: `${percent}%` }} />
        </div>
        <span className="num w-24 text-right text-sm text-ink-2">{percent}% sure</span>
      </div>
      {!confident && (
        <p className="mt-2 text-sm text-warn">
          Below {Math.round(diagnosis.threshold * 100)}%, so a person should check this invoice before a fix is prepared.
        </p>
      )}

      {diagnosis.reason && <p className="mt-4 text-sm">{readableCauses(diagnosis.reason)}</p>}

      {diagnosis.citedText.length > 0 && (
        <div className="mt-4 space-y-2">
          {diagnosis.citedText.map((text, i) => (
            <blockquote key={i} className="border-l-2 border-line-strong pl-3 text-sm italic text-ink-2">
              “{text}”
            </blockquote>
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-ink-3">
        {diagnosis.method === "person" ? "Set" : "Diagnosed"} {formatDateTime(diagnosis.createdAt)}
      </p>

      <CauseControls invoiceId={invoiceId} status={status} diagnosis={diagnosis} onChanged={onChanged} />
    </Card>
  );
}

function EvidenceItemView({ item, cited }: { item: EvidenceItem; cited: boolean }) {
  const s = sourceInfo[item.source];
  return (
    <li className="relative pb-6 pl-7 last:pb-0">
      <span className="absolute left-[5px] top-2 h-full w-px bg-line" aria-hidden="true" />
      <span
        className={`absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-surface ${cited ? "bg-violet" : "bg-line-strong"}`}
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={s.tone}>{s.label}</Badge>
        {cited && <Badge tone="violet">Used in diagnosis</Badge>}
        <span className="text-xs text-ink-3">{formatDateTime(item.occurredAt ?? item.capturedAt)}</span>
      </div>
      <p className="mt-1.5 text-sm font-medium">{item.summary}</p>
      {item.excerpt && (
        <details className="group mt-1">
          <summary className="cursor-pointer list-none text-sm text-ink-2 hover:text-ink">
            <span className="inline-flex items-center gap-1">
              <Icon name="chevronRight" size={14} className="transition-transform group-open:rotate-90" />
              Show the message
            </span>
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-sans text-sm text-ink-2">
            {item.excerpt}
          </pre>
        </details>
      )}
    </li>
  );
}

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<InvoiceDetail>(`/invoices/${id}`);

  if (loading && !data) return <Loading rows={5} />;
  if (error || !data) {
    return error === "Not found" || error === "Invoice not found" ? (
      <EmptyState icon="invoice" title="Invoice not found" action={<Link href="/invoices" className="text-sm font-medium underline">Back to invoices</Link>}>
        It may belong to another account, or the link is wrong.
      </EmptyState>
    ) : (
      <ErrorBox message={error ?? "Invoice not found"} onRetry={reload} />
    );
  }

  const cited = new Set(data.diagnosis?.evidenceIds ?? []);
  const facts = [
    { label: "Due", value: formatDate(data.dueDate) },
    { label: "Overdue", value: data.status === "RESOLVED" ? "Paid" : `${data.daysOverdue} days` },
    { label: "PO number", value: data.poNumber ?? "Not linked" },
    { label: "Ariba invoice", value: data.aribaInvoiceId ?? "Not checked yet" },
    { label: "Buyer email", value: data.customerEmail ?? "None on file" },
  ];

  return (
    <>
      <Link href="/invoices" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <Icon name="chevronLeft" size={16} />
        Invoices
      </Link>

      <header className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="num text-[26px] font-semibold leading-tight">Invoice {data.invoiceNumber}</h1>
            <StatusBadge status={data.status} />
          </div>
          <p className="mt-1 text-ink-2">{data.customerName}</p>
        </div>
        <p className="num text-3xl font-semibold tracking-[-0.02em]">{formatMoney(data.amount, data.currency)}</p>
      </header>

      {data.archivedAt && (
        <p className="mt-5 flex items-start gap-2 rounded-lg bg-warn-bg px-3 py-2.5 text-sm text-ink">
          <Icon name="eyeOff" size={17} className="mt-0.5 shrink-0 text-warn" />
          <span>
            Hidden from your lists: this invoice is outside the QuickBooks time range you picked on{" "}
            <Link href="/connections" className="font-medium underline underline-offset-4">
              Connections
            </Link>
            . Widen the range and it comes back, with everything below.
          </span>
        </p>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-ink-3">{f.label}</dt>
            <dd className="num mt-0.5 truncate font-medium" title={f.value}>
              {f.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-x-10 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SectionTitle>Why it's stuck</SectionTitle>
          <DiagnosisCard invoiceId={data.id} status={data.status} diagnosis={data.diagnosis} onChanged={reload} />

          <SectionTitle>Fixes</SectionTitle>
          {data.fixes.length === 0 ? (
            <p className="text-sm text-ink-2">
              No fix yet. A fix is prepared once the cause is known; it then waits for you on the{" "}
              <Link href="/approvals" className="font-medium text-ink underline underline-offset-4">
                Approvals
              </Link>{" "}
              page.
            </p>
          ) : (
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {data.fixes.map((f) => {
                  const st = fixStatus(f.status, f.error);
                  return (
                    <li key={f.id}>
                      <Link href="/approvals" className="flex items-start justify-between gap-3 px-5 py-4 hover:bg-surface-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{f.summary}</p>
                          <p className="mt-1 text-xs text-ink-3">
                            {humanize(f.type)}, prepared {formatDateTime(f.createdAt)}
                          </p>
                        </div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>

        <div className="lg:col-span-2">
          <SectionTitle>Evidence</SectionTitle>
          {data.evidence.length === 0 ? (
            <EmptyState icon="search" title="No evidence yet">
              Connect Gmail and run a search, or run the Ariba check on the Connections page.
            </EmptyState>
          ) : (
            <Card>
              <ol>
                {data.evidence.map((item) => (
                  <EvidenceItemView key={item.id} item={item} cited={cited.has(item.id)} />
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
