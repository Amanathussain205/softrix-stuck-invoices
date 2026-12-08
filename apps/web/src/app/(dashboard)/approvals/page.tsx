"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type FixPayload, type FixRow, type GmailDraftInfo, type PrepareResult } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { CauseBadge, causeInfo } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

type Tab = "WAITING" | "TODO" | "HISTORY";

const fixStatusInfo: Record<string, { label: string; className: string }> = {
  PENDING_APPROVAL: { label: "Waiting for approval", className: "bg-blue-50 text-blue-700" },
  APPROVED: { label: "To do", className: "bg-amber-50 text-amber-700" },
  EXECUTED: { label: "Done", className: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "Rejected", className: "bg-slate-100 text-slate-600" },
  FAILED: { label: "Failed", className: "bg-red-50 text-red-700" },
  SUPERSEDED: { label: "Replaced", className: "bg-slate-100 text-slate-500" },
};

// "…changed the cause to APPROVED_NOT_PAID" → "…changed the cause to “Approved, not paid”"
function readableReason(text: string): string {
  return text.replace(/\b[A-Z][A-Z_]{3,}\b/g, (code) =>
    code in causeInfo ? `“${causeInfo[code as keyof typeof causeInfo].label}”` : code,
  );
}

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

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

// Change a fix's wording, steps or email before approving it.
function EditFixForm({ fix, onSaved, onCancel }: { fix: FixRow; onSaved: () => void; onCancel: () => void }) {
  const p: FixPayload = fix.payload ?? {};
  const [summary, setSummary] = useState(fix.summary);
  const [steps, setSteps] = useState((p.steps ?? []).join("\n"));
  const [to, setTo] = useState(p.email?.to ?? "");
  const [subject, setSubject] = useState(p.email?.subject ?? "");
  const [body, setBody] = useState(p.email?.body ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/fixes/${fix.id}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary,
          steps: steps.split("\n"),
          email: p.email ? { to, subject, body } : undefined,
        }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 space-y-4 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
      <label className="block text-sm">
        <span className="font-medium">Summary</span>
        <input className={`mt-1 ${inputClass}`} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="font-medium">Steps</span>
        <span className="ml-2 text-xs text-slate-500">one per line</span>
        <textarea className={`mt-1 ${inputClass}`} rows={Math.max(3, steps.split("\n").length + 1)} value={steps} onChange={(e) => setSteps(e.target.value)} />
      </label>
      {p.email && (
        <div className="space-y-2 text-sm">
          <p className="font-medium">Email to the buyer</p>
          <label className="block">
            <span className="text-xs text-slate-500">To</span>
            <input className={`mt-1 ${inputClass}`} type="email" placeholder="buyer@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Subject</span>
            <input className={`mt-1 ${inputClass}`} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Message</span>
            <textarea className={`mt-1 ${inputClass}`} rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// "Create Gmail draft": puts the email in the supplier's Gmail Drafts folder, ready to check and send.
function GmailDraftButton({ fixId, existing }: { fixId: string; existing?: GmailDraftInfo }) {
  const [draft, setDraft] = useState<GmailDraftInfo | undefined>(existing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      setDraft(await apiFetch<GmailDraftInfo>(`/fixes/${fixId}/gmail-draft`, { method: "POST" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the draft");
    } finally {
      setBusy(false);
    }
  }

  const draftsUrl = draft ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(draft.account)}#drafts` : "";

  return (
    <div className="mt-3 text-sm">
      {draft ? (
        <p className="text-emerald-700">
          Draft saved in Gmail ({draft.account}) {formatDateTime(draft.createdAt)} ·{" "}
          <a href={draftsUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
            Open Gmail drafts ↗
          </a>{" "}
          ·{" "}
          <button onClick={create} disabled={busy} className="text-slate-500 hover:underline">
            {busy ? "Saving…" : "Save again"}
          </button>
        </p>
      ) : (
        <Button variant="secondary" onClick={create} disabled={busy}>
          {busy ? "Saving draft…" : "Create Gmail draft"}
        </Button>
      )}
      {error && (
        <p className="mt-2 text-red-600">
          {error}{" "}
          {/connect/i.test(error) && (
            <Link href="/connections" className="font-medium text-blue-600 hover:underline">
              Go to Connections →
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

function FixCard({ fix, onChanged }: { fix: FixRow; onChanged: () => void }) {
  const p: FixPayload = fix.payload ?? {};
  const steps = p.steps ?? [];
  const [done, setDone] = useState<number[]>(p.doneSteps ?? []);
  const [busy, setBusy] = useState<"approve" | "reject" | "complete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const waiting = fix.status === "PENDING_APPROVAL";
  const todo = fix.status === "APPROVED";
  const allDone = steps.length === 0 || steps.every((_, i) => done.includes(i));
  const email = p.email;
  const emailText = email ? `To: ${email.to ?? ""}\nSubject: ${email.subject}\n\n${email.body}` : "";
  // A fix closed because the invoice got paid is "Not needed", not "Replaced".
  const status =
    fix.status === "SUPERSEDED" && fix.error?.startsWith("Not needed")
      ? { label: "Not needed (paid)", className: "bg-emerald-50 text-emerald-700" }
      : fixStatusInfo[fix.status];

  async function post(path: string, body: unknown = {}) {
    return apiFetch(`/fixes/${fix.id}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function act(kind: "approve" | "reject" | "complete") {
    setBusy(kind);
    setError(null);
    try {
      await post(kind);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  async function toggleStep(i: number) {
    const next = done.includes(i) ? done.filter((n) => n !== i) : [...done, i];
    setDone(next);
    try {
      await post("progress", { doneSteps: next });
    } catch (err) {
      setDone(done); // put it back if saving failed
      setError(err instanceof Error ? err.message : "Could not save");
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
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
      </div>

      {waiting && fix.citedText && fix.citedText.length > 0 && (
        <p className="mt-3 border-l-4 border-violet-300 bg-violet-50/50 px-3 py-2 text-sm italic text-slate-700">
          “{fix.citedText[0]}”
          {fix.confidence !== null && (
            <span className="ml-2 not-italic text-xs text-slate-500">({Math.round(fix.confidence * 100)}% sure)</span>
          )}
        </p>
      )}

      {editing && (
        <EditFixForm
          fix={fix}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}

      {!editing && steps.length > 0 && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">
            {todo ? `Your to-do list (${done.length}/${steps.length} done)` : waiting ? "What you'll need to do" : "Steps"}
          </p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {steps.map((step, i) => (
              <li key={i}>
                {todo ? (
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-blue-600"
                      checked={done.includes(i)}
                      onChange={() => toggleStep(i)}
                    />
                    <span className={done.includes(i) ? "text-slate-400 line-through" : ""}>{step}</span>
                  </label>
                ) : (
                  <span className="flex gap-2">
                    <span className="w-4 text-right text-slate-400">{i + 1}.</span>
                    {step}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!editing && p.needsFromSupplier && (waiting || todo) && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You'll need: {p.needsFromSupplier}</p>
      )}

      {!editing && fix.type === "ATTACH_DOCUMENT" && (waiting || todo) && (
        <Link href="/documents" className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline">
          {p.needsFromSupplier ? "Upload your W-9 on the Documents page →" : "Download the W-9 on file from the Documents page →"}
        </Link>
      )}

      {!editing && email && (
        <details className="mt-4" open={todo}>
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
          {todo && <GmailDraftButton fixId={fix.id} existing={p.gmailDraft} />}
        </details>
      )}

      {fix.status === "SUPERSEDED" && fix.error && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{readableReason(fix.error)}</p>
      )}

      {p.outcome && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {formatDateTime(p.outcome.executedAt)} — {p.outcome.message}
        </p>
      )}

      {waiting && !editing && (
        <div className="mt-5 flex gap-2">
          <Button onClick={() => act("approve")} disabled={busy !== null}>
            {busy === "approve" ? "Approving…" : "Approve"}
          </Button>
          <Button variant="secondary" onClick={() => act("reject")} disabled={busy !== null}>
            {busy === "reject" ? "Rejecting…" : "Reject"}
          </Button>
          <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy !== null}>
            Edit
          </Button>
        </div>
      )}
      {todo && (
        <div className="mt-5 flex items-center gap-3">
          <Button onClick={() => act("complete")} disabled={busy !== null || !allDone}>
            {busy === "complete" ? "Saving…" : "Mark as done"}
          </Button>
          {!allDone && <span className="text-xs text-slate-500">Tick every step first</span>}
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <p className="mt-3 text-xs text-slate-400">
        Prepared {formatDateTime(fix.createdAt)}
        {p.editedAt && ` · edited by you ${formatDateTime(p.editedAt)}`}
        {fix.approvedAt && ` · approved ${formatDateTime(fix.approvedAt)}`}
        {fix.executedAt && ` · done ${formatDateTime(fix.executedAt)}`}
      </p>
    </Card>
  );
}

function lastActivity(f: FixRow): number {
  return new Date(f.executedAt ?? f.approvedAt ?? f.createdAt).getTime();
}

export default function ApprovalsPage() {
  const [tab, setTab] = useState<Tab>("WAITING");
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

  const all = data ?? [];
  const groups: Record<Tab, FixRow[]> = {
    WAITING: all.filter((f) => f.status === "PENDING_APPROVAL"),
    TODO: all.filter((f) => f.status === "APPROVED"),
    // Latest activity first, so a fix you just finished is at the top.
    HISTORY: all
      .filter((f) => !["PENDING_APPROVAL", "APPROVED"].includes(f.status))
      .sort((a, b) => lastActivity(b) - lastActivity(a)),
  };
  const tabs: [Tab, string][] = [
    ["WAITING", `Waiting for approval (${groups.WAITING.length})`],
    ["TODO", `To do (${groups.TODO.length})`],
    ["HISTORY", `History (${groups.HISTORY.length})`],
  ];
  const empty: Record<Tab, [string, string]> = {
    WAITING: ["Nothing to approve", "Run a full check on the Dashboard, or click “Prepare fixes”."],
    TODO: ["Nothing to do", "Approved fixes appear here as a checklist."],
    HISTORY: ["No history yet", "Finished and rejected fixes will show here."],
  };
  const shown = groups[tab];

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
        Approved fixes become a to-do list: you do the Ariba steps and send the ready-made email, then click “Mark as
        done”. The invoice is marked Resolved automatically once QuickBooks shows it paid.
      </p>
      {message && <p className="mb-4 rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-800">{message}</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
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
      {data && shown.length === 0 && <EmptyState title={empty[tab][0]}>{empty[tab][1]}</EmptyState>}
      <div className="space-y-4">
        {shown.map((fix) => (
          <FixCard key={`${fix.id}-${fix.status}`} fix={fix} onChanged={reload} />
        ))}
      </div>
    </>
  );
}
