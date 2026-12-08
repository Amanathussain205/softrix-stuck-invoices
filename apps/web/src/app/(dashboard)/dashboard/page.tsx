"use client";

import Link from "next/link";
import { useState } from "react";
import type { InvoiceStatus } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import {
  apiFetch,
  type FixRow,
  type InvoiceRow,
  type InvoiceSummary,
  type PipelineStep,
  type RecoveryNumbers,
} from "@/lib/api";
import { formatMoney, formatMoneyShort, plural } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { CauseBadge, causeInfo } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, PageHeader, SectionTitle, Skeleton } from "@/components/ui/States";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { useToast } from "@/components/ui/Toast";

// The road every overdue invoice travels, from found to paid.
const STAGES: { key: string; label: string; hint: string; statuses: InvoiceStatus[]; color: string; text: string }[] = [
  {
    key: "found",
    label: "Not looked at yet",
    hint: "Found in QuickBooks, not diagnosed",
    statuses: ["OVERDUE", "INVESTIGATING"],
    color: "bg-ink-3",
    text: "text-ink-2",
  },
  {
    key: "human",
    label: "Needs a person",
    hint: "The assistant isn't sure, or you rejected its fix",
    statuses: ["NEEDS_HUMAN"],
    color: "bg-warn",
    text: "text-warn",
  },
  {
    key: "you",
    label: "Waiting for you",
    hint: "A fix is ready for your approval",
    statuses: ["DIAGNOSED", "AWAITING_APPROVAL"],
    color: "bg-info",
    text: "text-info",
  },
  {
    key: "underway",
    label: "Fix under way",
    hint: "Approved and being worked on",
    statuses: ["FIX_IN_PROGRESS"],
    color: "bg-violet",
    text: "text-violet",
  },
  { key: "paid", label: "Paid", hint: "QuickBooks shows the money arrived", statuses: ["RESOLVED"], color: "bg-ok", text: "text-ok" },
];

const stepIcon: Record<PipelineStep["status"], { icon: "check" | "alert" | "info"; className: string }> = {
  done: { icon: "check", className: "bg-ok-bg text-ok" },
  skipped: { icon: "info", className: "bg-neutral-bg text-ink-2" },
  failed: { icon: "alert", className: "bg-bad-bg text-bad" },
};

// The signature element: where every overdue dollar is right now, as one bar.
function MoneyRoute({ summary }: { summary: InvoiceSummary }) {
  const s = summary.byStatus;
  const stages = STAGES.map((st) => ({
    ...st,
    count: st.statuses.reduce((n, k) => n + s[k].count, 0),
    total: st.statuses.reduce((n, k) => n + s[k].total, 0),
  }));
  const all = stages.reduce((n, st) => n + st.total, 0);
  const stuck = stages.filter((st) => st.key !== "paid");
  const stuckTotal = stuck.reduce((n, st) => n + st.total, 0);
  const stuckCount = stuck.reduce((n, st) => n + st.count, 0);
  const paid = stages.find((st) => st.key === "paid")!;

  return (
    <section aria-labelledby="route-title" className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
      <h2 id="route-title" className="max-w-3xl text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[34px]">
        {stuckCount === 0 ? (
          <>Nothing is stuck right now.</>
        ) : (
          <>
            <span className="num">{formatMoneyShort(stuckTotal)}</span> is still owed to you on{" "}
            {plural(stuckCount, "invoice")}.
          </>
        )}
      </h2>
      <p className="mt-2 text-ink-2">
        <span className="num font-medium text-ok">{formatMoney(paid.total)}</span> has been paid so far, out of{" "}
        <span className="num">{formatMoney(all)}</span> that was overdue.
      </p>

      {all > 0 && (
        <div
          className="mt-7 flex h-4 w-full origin-left gap-[3px] overflow-hidden rounded-full [animation:route-grow_700ms_cubic-bezier(.2,.8,.2,1)]"
          role="img"
          aria-label={stages.map((st) => `${st.label}: ${formatMoney(st.total)}`).join(", ")}
        >
          {stages
            .filter((st) => st.total > 0)
            .map((st) => (
              <div
                key={st.key}
                className={`${st.color} h-full first:rounded-l-full last:rounded-r-full`}
                style={{ width: `${Math.max(1.5, (st.total / all) * 100)}%` }}
                title={`${st.label}: ${formatMoney(st.total)}`}
              />
            ))}
        </div>
      )}

      <ol className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        {stages.map((st) => (
          <li key={st.key}>
            <Link
              href={`/invoices?stage=${st.key}`}
              className="group block rounded-lg outline-offset-4"
              title={st.hint}
            >
              <span className="flex items-center gap-2 text-sm text-ink-2 group-hover:text-ink">
                <span className={`h-2.5 w-2.5 rounded-full ${st.color}`} aria-hidden="true" />
                {st.label}
              </span>
              <span className={`num mt-1 block text-xl font-semibold ${st.total > 0 ? "text-ink" : "text-ink-3"}`}>
                {formatMoney(st.total)}
              </span>
              <span className="num block text-xs text-ink-3">{plural(st.count, "invoice")}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WaitingForYou({ fixes }: { fixes: FixRow[] }) {
  if (fixes.length === 0) {
    return (
      <EmptyState icon="check" title="You're all caught up">
        No fixes are waiting for your approval.
      </EmptyState>
    );
  }
  return (
    <Card className="p-0">
      <ul className="divide-y divide-line">
        {fixes.slice(0, 5).map((f) => (
          <li key={f.id}>
            <Link href="/approvals" className="flex items-start gap-3 px-5 py-4 transition-colors hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-semibold">{f.invoiceNumber}</span>
                  <span className="truncate text-sm text-ink-2">{f.customerName}</span>
                  <CauseBadge cause={f.cause} />
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-2">{f.summary}</p>
              </div>
              <span className="num shrink-0 text-sm font-semibold">{formatMoney(f.amount, f.currency)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {fixes.length > 5 && (
        <Link href="/approvals" className="block border-t border-line px-5 py-3 text-sm font-medium text-ink-2 hover:text-ink">
          See all {fixes.length} fixes waiting
        </Link>
      )}
    </Card>
  );
}

function WhyStuck({ data }: { data: RecoveryNumbers }) {
  const biggest = Math.max(1, ...data.stuckByCause.map((c) => c.total));
  const rate = data.recoveryRate === null ? "—" : `${Math.round(data.recoveryRate * 100)}%`;
  return (
    <Card>
      {data.stuckByCause.length === 0 ? (
        <p className="text-sm text-ink-2">No money is stuck.</p>
      ) : (
        <ul className="space-y-3.5">
          {data.stuckByCause.map((c) => {
            const label = c.cause === "NOT_DIAGNOSED" ? "Not diagnosed yet" : causeInfo[c.cause].label;
            return (
              <li key={c.cause}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-ink-2">
                    {label} <span className="num text-ink-3">({c.count})</span>
                  </span>
                  <span className="num font-medium">{formatMoney(c.total)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-bg">
                  <div className="h-full rounded-full bg-warn" style={{ width: `${Math.max(2, (c.total / biggest) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 text-sm">
        <div>
          <dt className="text-ink-3">Recovery rate</dt>
          <dd className="num mt-0.5 text-lg font-semibold">{rate}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Fix to payment</dt>
          <dd className="num mt-0.5 text-lg font-semibold">
            {data.avgDaysFixToPaid === null ? "—" : `${data.avgDaysFixToPaid} d`}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">Paid after a fix</dt>
          <dd className="num mt-0.5 text-lg font-semibold">{formatMoneyShort(data.recoveredAfterFix.total)}</dd>
        </div>
      </dl>
    </Card>
  );
}

export default function DashboardPage() {
  const summary = useApi<InvoiceSummary>("/invoices/summary");
  const all = useApi<InvoiceRow[]>("/invoices");
  const recovery = useApi<RecoveryNumbers>("/invoices/recovery");
  const waiting = useApi<FixRow[]>("/fixes?status=PENDING_APPROVAL");
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<PipelineStep[] | null>(null);

  async function runFullCheck() {
    setRunning(true);
    setSteps(null);
    try {
      const r = await apiFetch<{ steps: PipelineStep[] }>("/pipeline/run", { method: "POST" });
      setSteps(r.steps);
      const failed = r.steps.filter((s) => s.status === "failed").length;
      if (failed > 0) toast.error("Full check finished with problems", `${plural(failed, "step")} failed. Details below.`);
      else toast.success("Full check finished", "Everything is up to date.");
      await Promise.all([summary.reload(), all.reload(), recovery.reload(), waiting.reload()]);
      announceChange();
    } catch (err) {
      toast.error("Full check failed", err instanceof Error ? err.message : undefined);
    } finally {
      setRunning(false);
    }
  }

  if (summary.error) return <ErrorBox message={summary.error} onRetry={summary.reload} />;

  const open = (all.data ?? []).filter((r) => r.status !== "RESOLVED");

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Where your overdue money is, and what needs you next."
        action={
          <Button onClick={runFullCheck} loading={running} icon="refresh">
            {running ? "Checking everything…" : "Run full check"}
          </Button>
        }
      />

      {steps && (
        <Card className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">Full check</p>
            <button onClick={() => setSteps(null)} className="rounded-md p-1 text-ink-3 hover:bg-neutral-bg hover:text-ink" aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </div>
          <ol className="mt-3 space-y-2">
            {steps.map((st) => (
              <li key={st.step} className="flex items-start gap-3 text-sm">
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${stepIcon[st.status].className}`}>
                  <Icon name={stepIcon[st.status].icon} size={12} />
                </span>
                <span>
                  <span className="font-medium">{st.step}.</span> <span className="text-ink-2">{st.message}</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {summary.data ? <MoneyRoute summary={summary.data} /> : <Skeleton className="h-64 rounded-2xl" />}

      <div className="grid gap-x-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SectionTitle
            action={
              (waiting.data?.length ?? 0) > 0 && (
                <Link href="/approvals" className="text-sm font-medium text-ink-2 hover:text-ink">
                  Open approvals
                </Link>
              )
            }
          >
            Waiting for your approval
          </SectionTitle>
          {waiting.data ? <WaitingForYou fixes={waiting.data} /> : <Skeleton className="h-56 rounded-xl" />}
        </div>
        <div className="lg:col-span-2">
          <SectionTitle>Why money is stuck</SectionTitle>
          {recovery.data ? <WhyStuck data={recovery.data} /> : <Skeleton className="h-56 rounded-xl" />}
        </div>
      </div>

      <SectionTitle
        action={
          <Link href="/invoices" className="text-sm font-medium text-ink-2 hover:text-ink">
            All invoices
          </Link>
        }
      >
        Most overdue
      </SectionTitle>
      {all.data ? (
        open.length > 0 ? (
          <InvoiceTable rows={[...open].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 6)} />
        ) : (
          <EmptyState
            icon="invoice"
            title="No overdue invoices"
            action={
              <Button variant="secondary" onClick={runFullCheck} loading={running}>
                Run full check
              </Button>
            }
          >
            Connect QuickBooks on the Connections page, then run a full check to find overdue invoices.
          </EmptyState>
        )
      ) : (
        <Skeleton className="h-64 rounded-xl" />
      )}
    </>
  );
}
