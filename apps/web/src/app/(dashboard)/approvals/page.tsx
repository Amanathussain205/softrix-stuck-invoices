"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { foldAway } from "@/lib/motion";
import { announceChange, useApi } from "@/hooks/useApi";
import { apiFetch, type FixPayload, type FixRow, type GmailDraftInfo, type PrepareResult } from "@/lib/api";
import { formatDateTime, formatMoney, plural } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { CauseBadge, readableCauses } from "@/components/ui/CauseBadge";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";
import { errorText, useToast } from "@/components/ui/Toast";

type Tab = "WAITING" | "TODO" | "HISTORY";

function statusOf(fix: FixRow): { label: string; tone: Tone } {
  if (fix.status === "SUPERSEDED") {
    return fix.error?.startsWith("Not needed") ? { label: "Not needed (paid)", tone: "ok" } : { label: "Replaced", tone: "neutral" };
  }
  const map: Record<string, { label: string; tone: Tone }> = {
    PENDING_APPROVAL: { label: "Waiting for approval", tone: "info" },
    APPROVED: { label: "To do", tone: "warn" },
    EXECUTED: { label: "Done", tone: "ok" },
    REJECTED: { label: "Rejected", tone: "neutral" },
    FAILED: { label: "Failed", tone: "bad" },
  };
  return map[fix.status];
}

const inputClass =
  "w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm placeholder:text-ink-3 focus:border-focus focus:outline-none";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={copied ? "check" : "copy"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy email"}
    </Button>
  );
}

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
  const toast = useToast();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/fixes/${fix.id}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary, steps: steps.split("\n"), email: p.email ? { to, subject, body } : undefined }),
      });
      toast.success("Changes saved", `Fix for invoice ${fix.invoiceNumber}.`);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Could not save"));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-5 space-y-4 rounded-xl border border-line bg-surface-2 p-4">
      <label className="block text-sm">
        <span className="font-medium">Summary</span>
        <input className={`mt-1.5 ${inputClass}`} value={summary} onChange={(e) => setSummary(e.target.value)} required />
      </label>
      <label className="block text-sm">
        <span className="font-medium">Steps</span>
        <span className="ml-2 text-xs text-ink-3">One per line</span>
        <textarea
          className={`mt-1.5 ${inputClass}`}
          rows={Math.max(3, steps.split("\n").length + 1)}
          value={steps}
          onChange={(e) => setSteps(e.target.value)}
        />
      </label>
      {p.email && (
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <label className="block">
            <span className="font-medium">To</span>
            <input className={`mt-1.5 ${inputClass}`} type="email" placeholder="buyer@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="block">
            <span className="font-medium">Subject</span>
            <input className={`mt-1.5 ${inputClass}`} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="block sm:col-span-2">
            <span className="font-medium">Message</span>
            <textarea className={`mt-1.5 ${inputClass}`} rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" loading={saving}>
          Save changes
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// Puts the email in the supplier's Gmail Drafts folder, ready to check and send.
function GmailDraftButton({ fixId, existing }: { fixId: string; existing?: GmailDraftInfo }) {
  const [draft, setDraft] = useState<GmailDraftInfo | undefined>(existing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const d = await apiFetch<GmailDraftInfo>(`/fixes/${fixId}/gmail-draft`, { method: "POST" });
      setDraft(d);
      toast.success("Draft saved in Gmail", `Open your Drafts folder in ${d.account} to check and send it.`);
    } catch (err) {
      setError(errorText(err, "Could not save the draft"));
    } finally {
      setBusy(false);
    }
  }

  const draftsUrl = draft ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(draft.account)}#drafts` : "";

  return (
    <div className="mt-3">
      {draft ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="inline-flex items-center gap-1.5 text-ok">
            <Icon name="check" size={16} />
            Draft saved in Gmail {formatDateTime(draft.createdAt)}
          </span>
          <a href={draftsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline underline-offset-4">
            Open Gmail drafts
            <Icon name="external" size={14} />
          </a>
          <Button size="sm" variant="ghost" onClick={create} loading={busy}>
            Save again
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" icon="mail" onClick={create} loading={busy}>
          Create Gmail draft
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-bad">
          {error}{" "}
          {/connect/i.test(error) && (
            <Link href="/connections" className="font-medium underline underline-offset-4">
              Go to Connections
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

function FixCard({
  fix,
  onChanged,
  onMoved,
}: {
  fix: FixRow;
  onChanged: () => void;
  onMoved: (to: Tab) => Promise<void>; // the fix left this tab for another one
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const p: FixPayload = fix.payload ?? {};
  const steps = p.steps ?? [];
  const [done, setDone] = useState<number[]>(p.doneSteps ?? []);
  const [busy, setBusy] = useState<"approve" | "reject" | "complete" | null>(null);
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const toast = useToast();

  const waiting = fix.status === "PENDING_APPROVAL";
  const todo = fix.status === "APPROVED";
  const allDone = steps.length === 0 || steps.every((_, i) => done.includes(i));
  const email = p.email;
  const emailText = email ? `To: ${email.to ?? ""}\nSubject: ${email.subject}\n\n${email.body}` : "";
  const status = statusOf(fix);

  async function post(path: string, body: unknown = {}) {
    return apiFetch(`/fixes/${fix.id}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function act(kind: "approve" | "reject" | "complete") {
    setBusy(kind);
    try {
      await post(kind, kind === "reject" ? { reason: reason.trim() || undefined } : {});
      const words = {
        approve: ["Fix approved", "It's now on your To do list."],
        reject: ["Fix rejected", "The invoice is marked as needing a person."],
        complete: ["Marked as done", "The invoice is marked paid once QuickBooks shows the money."],
      }[kind];
      toast.success(words[0], `Invoice ${fix.invoiceNumber}. ${words[1]}`);
      setRejecting(false);
      // The card folds away toward the tab it moves to (To do and History sit to the right),
      // then the list reloads and that tab's count pops.
      await foldAway(rootRef.current, 1);
      await onMoved(kind === "approve" ? "TODO" : "HISTORY");
    } catch (err) {
      toast.error("That didn't work", errorText(err));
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
      toast.error("Couldn't save the tick", errorText(err));
    }
  }

  return (
    <div ref={rootRef}>
    <Card as="article" className="p-0">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link href={`/invoices/${fix.invoiceId}`} className="num font-semibold underline-offset-4 hover:underline">
                Invoice {fix.invoiceNumber}
              </Link>
              <span className="text-sm text-ink-2">{fix.customerName}</span>
              <span className="num text-sm font-medium">{formatMoney(fix.amount, fix.currency)}</span>
              <CauseBadge cause={fix.cause} />
            </div>
            <h3 className="mt-2 text-[17px] font-semibold leading-snug">{fix.summary}</h3>
          </div>
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
        </div>

        {waiting && fix.citedText && fix.citedText.length > 0 && (
          <blockquote className="mt-3 border-l-2 border-line-strong pl-3 text-sm italic text-ink-2">
            “{fix.citedText[0]}”
            {fix.confidence !== null && (
              <span className="num ml-2 not-italic text-ink-3">({Math.round(fix.confidence * 100)}% sure)</span>
            )}
          </blockquote>
        )}

        {editing ? (
          <EditFixForm
            fix={fix}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              onChanged();
            }}
          />
        ) : (
          <>
            {steps.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-medium">
                  {todo ? (
                    <>
                      Your to-do list <span className="num font-normal text-ink-3">({done.length} of {steps.length} done)</span>
                    </>
                  ) : waiting ? (
                    "What you'll do after approving"
                  ) : (
                    "Steps"
                  )}
                </p>
                <ol className="mt-2 space-y-1">
                  {steps.map((step, i) => (
                    <li key={i}>
                      {todo ? (
                        <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-[var(--ok)]"
                            checked={done.includes(i)}
                            onChange={() => toggleStep(i)}
                          />
                          <span className={done.includes(i) ? "text-ink-3 line-through" : ""}>{step}</span>
                        </label>
                      ) : (
                        <span className="flex gap-3 px-2 py-1 text-sm">
                          <span className="num w-4 shrink-0 text-right text-ink-3">{i + 1}.</span>
                          {step}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {p.needsFromSupplier && (waiting || todo) && (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-warn-bg px-3 py-2.5 text-sm text-ink">
                <Icon name="alert" size={16} className="mt-0.5 text-warn" />
                <span>
                  You'll need: {p.needsFromSupplier}
                  {fix.type === "ATTACH_DOCUMENT" && (
                    <>
                      {" "}
                      <Link href="/documents" className="font-medium underline underline-offset-4">
                        Upload it on the Documents page
                      </Link>
                    </>
                  )}
                </span>
              </p>
            )}
            {!p.needsFromSupplier && fix.type === "ATTACH_DOCUMENT" && (waiting || todo) && (
              <p className="mt-4 text-sm text-ink-2">
                Your W-9 is on the{" "}
                <Link href="/documents" className="font-medium text-ink underline underline-offset-4">
                  Documents page
                </Link>
                .
              </p>
            )}

            {email && (
              <details className="group mt-5 rounded-xl border border-line" open={todo}>
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
                  <Icon name="chevronRight" size={16} className="text-ink-3 transition-transform group-open:rotate-90" />
                  Email to the buyer
                  <span className="truncate font-normal text-ink-3">{email.subject}</span>
                </summary>
                <div className="border-t border-line px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-ink-2">
                      <dt className="text-ink-3">To</dt>
                      <dd>{email.to ?? <span className="text-warn">No email on file for this customer</span>}</dd>
                      <dt className="text-ink-3">Subject</dt>
                      <dd>{email.subject}</dd>
                    </dl>
                    <CopyButton text={emailText} />
                  </div>
                  <pre className="mt-3 whitespace-pre-wrap font-sans leading-relaxed">{email.body}</pre>
                  {todo && <GmailDraftButton fixId={fix.id} existing={p.gmailDraft} />}
                </div>
              </details>
            )}

            {fix.status === "SUPERSEDED" && fix.error && (
              <p className="mt-4 text-sm text-ink-2">{readableCauses(fix.error)}</p>
            )}
            {fix.status === "REJECTED" && fix.error && <p className="mt-4 text-sm text-ink-2">Your reason: {fix.error}</p>}
            {p.outcome && (
              <p className="mt-4 flex items-center gap-2 text-sm text-ok">
                <Icon name="check" size={16} />
                {p.outcome.message}
              </p>
            )}
          </>
        )}
      </div>

      {(waiting || todo) && !editing && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-5 py-3 sm:px-6">
          {waiting && (
            <>
              <Button icon="check" onClick={() => act("approve")} loading={busy === "approve"} disabled={busy !== null}>
                Approve
              </Button>
              <Button variant="secondary" icon="edit" onClick={() => setEditing(true)} disabled={busy !== null}>
                Edit
              </Button>
              <Button variant="ghost" onClick={() => setRejecting(true)} disabled={busy !== null} className="sm:ml-auto">
                Reject
              </Button>
            </>
          )}
          {todo && (
            <>
              <Button icon="check" onClick={() => act("complete")} loading={busy === "complete"} disabled={busy !== null || !allDone}>
                Mark as done
              </Button>
              {!allDone && <span className="text-sm text-ink-3">Tick every step first</span>}
            </>
          )}
        </div>
      )}

      <p className={`px-5 pb-4 text-xs text-ink-3 sm:px-6 ${(waiting || todo) && !editing ? "pt-3" : "-mt-2"}`}>
        Prepared {formatDateTime(fix.createdAt)}
        {p.editedAt && `, edited by you ${formatDateTime(p.editedAt)}`}
        {fix.approvedAt && `, approved ${formatDateTime(fix.approvedAt)}`}
        {fix.executedAt && `, done ${formatDateTime(fix.executedAt)}`}
      </p>

      <ConfirmDialog
        open={rejecting}
        title={`Reject the fix for invoice ${fix.invoiceNumber}?`}
        confirmLabel="Reject fix"
        danger
        busy={busy === "reject"}
        onConfirm={() => act("reject")}
        onClose={() => setRejecting(false)}
      >
        <p>Nothing will be done. The invoice is marked as needing a person, and this fix won't be suggested again.</p>
        <label className="mt-4 block">
          <span className="font-medium text-ink">Reason (optional)</span>
          <textarea
            className={`mt-1.5 ${inputClass}`}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: we already called the buyer"
          />
        </label>
      </ConfirmDialog>
    </Card>
    </div>
  );
}

function lastActivity(f: FixRow): number {
  return new Date(f.executedAt ?? f.approvedAt ?? f.createdAt).getTime();
}

export default function ApprovalsPage() {
  const [tab, setTab] = useState<Tab>("WAITING");
  const { data, error, loading, reload } = useApi<FixRow[]>("/fixes");
  const [preparing, setPreparing] = useState(false);
  const [bump, setBump] = useState<{ tab: Tab; n: number }>({ tab: "WAITING", n: 0 });
  const toast = useToast();

  async function moved(to: Tab) {
    await reload();
    setBump((b) => ({ tab: to, n: b.n + 1 }));
    announceChange();
  }

  async function prepare() {
    setPreparing(true);
    try {
      const r = await apiFetch<PrepareResult>("/fixes/prepare", { method: "POST" });
      if (r.prepared > 0) toast.success(`${plural(r.prepared, "new fix", "new fixes")} prepared`, "They're waiting for your approval.");
      else toast.info("No new fixes", "Diagnose invoices first, or every diagnosed invoice already has a fix.");
      await reload();
      announceChange();
    } catch (err) {
      toast.error("Couldn't prepare fixes", errorText(err));
    } finally {
      setPreparing(false);
    }
  }

  const all = data ?? [];
  const groups: Record<Tab, FixRow[]> = {
    WAITING: all.filter((f) => f.status === "PENDING_APPROVAL"),
    TODO: all.filter((f) => f.status === "APPROVED"),
    HISTORY: all.filter((f) => !["PENDING_APPROVAL", "APPROVED"].includes(f.status)).sort((a, b) => lastActivity(b) - lastActivity(a)),
  };
  const tabs: [Tab, string][] = [
    ["WAITING", "Waiting for approval"],
    ["TODO", "To do"],
    ["HISTORY", "History"],
  ];
  const empty: Record<Tab, { title: string; body: string; icon: "check" | "approve" | "history" }> = {
    WAITING: { title: "Nothing to approve", body: "Run a full check on the dashboard, or prepare fixes for diagnosed invoices.", icon: "check" },
    TODO: { title: "Your to-do list is empty", body: "When you approve a fix, its steps appear here as a checklist.", icon: "approve" },
    HISTORY: { title: "No history yet", body: "Finished, rejected and replaced fixes are kept here.", icon: "history" },
  };
  const shown = groups[tab];

  return (
    <>
      <PageHeader
        title="Approvals"
        subtitle="Fixes the assistant has prepared. Nothing happens until you approve one. Approved fixes become a checklist you work through, with the buyer email ready to send."
        action={
          <Button variant="secondary" icon="sparkle" onClick={prepare} loading={preparing}>
            Prepare fixes
          </Button>
        }
      />

      <div role="tablist" aria-label="Fixes" className="mb-5 flex gap-6 border-b border-line">
        {tabs.map(([key, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={`-mb-px flex items-center gap-2 border-b-2 pb-3 text-sm transition-colors ${
                active ? "border-ink font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink"
              }`}
            >
              {label}
              {data && (
                <span
                  key={bump.tab === key ? `bump-${bump.n}` : "count"}
                  className={`num inline-block rounded-full px-1.5 text-xs ${
                    active ? "bg-brand text-brand-fg" : "bg-neutral-bg text-ink-2"
                  } ${bump.tab === key && bump.n > 0 ? "count-bump" : ""}`}
                >
                  {groups[key].length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading && !data && <Loading rows={3} />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && shown.length === 0 && (
        <EmptyState icon={empty[tab].icon} title={empty[tab].title}>
          {empty[tab].body}
        </EmptyState>
      )}
      <div className="space-y-4">
        {shown.map((fix) => (
          <FixCard
            key={`${fix.id}-${fix.status}-${fix.payload?.editedAt ?? ""}`}
            fix={fix}
            onChanged={reload}
            onMoved={moved}
          />
        ))}
      </div>
    </>
  );
}
