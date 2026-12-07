"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type FixPayload, type FixRow, type PrepareResult } from "@/lib/api";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { CauseBadge } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

const fixStatusStyle: Record<string, string> = {
  PENDING_APPROVAL: "bg-blue-50 text-blue-700",
  APPROVED: "bg-sky-50 text-sky-700",
  EXECUTED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-slate-100 text-slate-600",
  FAILED: "bg-red-50 text-red-700",
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="text-xs font-medium text-blue-600 hover:underline"
    >
      {copied ? "Copied ✓" : "Copy email"}
    </button>
  );
}

function FixCard({ fix, onChanged }: { fix: FixRow; onChanged: () => void }) {
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p: FixPayload = fix.payload ?? {};
  const pending = fix.status === "PENDING_APPROVAL";
  const email = p.email;
  const emailText = email ? `To: ${email.to ?? ""}\nSubject: ${email.subject}\n\n${email.body}` : "";

  async function act(kind: "approve" | "reject") {
    setBusy(kind);
    setError(null);
    try {
      await apiFetch(`/fixes/${fix.id}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/invoices/${fix.invoiceId}`} className="font-semibold text-blue-700 hover:underline">
              Invoice #{fix.invoiceNumber}
            </Link>
            <span className="text-sm text-slate-500">
              {fix.customerName} · {formatMoney(fix.amount, fix.currency)}
            </span>
            <CauseBadge cause={fix.cause} />
          </div>
          <p className="mt-2 font-medium">{fix.summary}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${fixStatusStyle[fix.status]}`}>
          {humanize(fix.status)}
        </span>
      </div>

      {fix.citedText && fix.citedText.length > 0 && (
        <p className="mt-3 border-l-4 border-violet-300 bg-violet-50/50 px-3 py-2 text-sm italic text-slate-700">
          “{fix.citedText[0]}”
          {fix.confidence !== null && (
            <span className="ml-2 not-italic text-xs text-slate-500">({Math.round(fix.confidence * 100)}% sure)</span>
          )}
        </p>
      )}

      {p.steps && p.steps.length > 0 && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">What will happen</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
            {p.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      )}

      {p.needsFromSupplier && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Needed from you first: {p.needsFromSupplier}
        </p>
      )}

      {email && (
        <details className="mt-4" open={pending}>
          <summary className="cursor-pointer text-sm text-blue-600 hover:underline">Email to the buyer</summary>
          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="text-slate-600">
                <p>
                  <span className="text-slate-400">To:</span> {email.to ?? "No email on file for this customer"}
                </p>
                <p>
                  <span className="text-slate-400">Subject:</span> {email.subject}
                </p>
              </div>
              <CopyButton text={emailText} />
            </div>
            <pre className="mt-3 whitespace-pre-wrap font-sans text-slate-700">{email.body}</pre>
          </div>
        </details>
      )}

      {p.outcome && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {formatDateTime(p.outcome.executedAt)} — {p.outcome.message}
        </p>
      )}

      {pending && (
        <div className="mt-5 flex gap-2">
          <Button onClick={() => act("approve")} disabled={busy !== null}>
            {busy === "approve" ? "Running…" : "Approve & run"}
          </Button>
          <Button variant="secondary" onClick={() => act("reject")} disabled={busy !== null}>
            {busy === "reject" ? "Rejecting…" : "Reject"}
          </Button>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <p className="mt-3 text-xs text-slate-400">Prepared {formatDateTime(fix.createdAt)}</p>
    </Card>
  );
}

export default function ApprovalsPage() {
  const [tab, setTab] = useState<"PENDING" | "DONE">("PENDING");
  const { data, error, loading, reload } = useApi<FixRow[]>("/fixes");
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function prepare() {
    setPreparing(true);
    setMessage(null);
    try {
      const r = await apiFetch<PrepareResult>("/fixes/prepare", { method: "POST" });
      setMessage(r.prepared > 0 ? `${r.prepared} new fixes prepared.` : "No new fixes — diagnose invoices first.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not prepare fixes");
    } finally {
      setPreparing(false);
    }
  }

  const pending = (data ?? []).filter((f) => f.status === "PENDING_APPROVAL");
  const done = (data ?? []).filter((f) => f.status !== "PENDING_APPROVAL");
  const shown = tab === "PENDING" ? pending : done;

  return (
    <>
      <PageHeader
        title="Approvals"
        subtitle="Fixes the assistant has prepared. Nothing happens until you approve."
        action={
          <Button variant="secondary" onClick={prepare} disabled={preparing}>
            {preparing ? "Preparing…" : "Prepare fixes"}
          </Button>
        }
      />

      <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
        Demo mode: approving a fix records it and gets the email ready to copy. Ariba steps are simulated and emails are
        not sent automatically.
      </p>
      {message && <p className="mb-4 rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-800">{message}</p>}

      <div className="mb-4 flex gap-2">
        {(
          [
            ["PENDING", `Waiting (${pending.length})`],
            ["DONE", `History (${done.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
              tab === key ? "bg-blue-600 text-white ring-blue-600" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && shown.length === 0 && (
        <EmptyState title={tab === "PENDING" ? "Nothing to approve" : "No history yet"}>
          {tab === "PENDING"
            ? "Run a full check on the Dashboard, or diagnose invoices and click “Prepare fixes”."
            : "Approved and rejected fixes will show here."}
        </EmptyState>
      )}
      <div className="space-y-4">
        {shown.map((fix) => (
          <FixCard key={fix.id} fix={fix} onChanged={reload} />
        ))}
      </div>
    </>
  );
}
