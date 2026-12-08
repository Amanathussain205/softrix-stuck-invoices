"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type InvoiceSummary, type InvoiceRow, type PipelineStep, type RecoveryNumbers } from "@/lib/api";
import { causeInfo } from "@/components/ui/CauseBadge";
import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ErrorBox, Loading, PageHeader } from "@/components/ui/States";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";

const OPEN_STATUSES = ["OVERDUE", "INVESTIGATING", "DIAGNOSED", "AWAITING_APPROVAL", "FIX_IN_PROGRESS", "NEEDS_HUMAN"] as const;

const stepStyle: Record<PipelineStep["status"], { icon: string; className: string }> = {
  done: { icon: "✓", className: "text-emerald-700" },
  skipped: { icon: "–", className: "text-slate-500" },
  failed: { icon: "✕", className: "text-red-600" },
};

// How much overdue money has been recovered, and where the rest is stuck.
function RecoverySection({ data }: { data: RecoveryNumbers }) {
  const rate = data.recoveryRate === null ? "—" : `${Math.round(data.recoveryRate * 100)}%`;
  const cards = [
    {
      label: "Recovered with the assistant",
      value: formatMoney(data.recoveredAfterFix.total),
      hint: `${data.recoveredAfterFix.count} ${data.recoveredAfterFix.count === 1 ? "invoice" : "invoices"} paid after a fix was done`,
    },
    {
      label: "Recovery rate",
      value: rate,
      hint: `${formatMoney(data.recovered.total)} paid of ${formatMoney(data.recovered.total + data.stillStuck.total)} overdue`,
    },
    {
      label: "Fix to payment",
      value: data.avgDaysFixToPaid === null ? "—" : `${data.avgDaysFixToPaid} days`,
      hint: "Average time from a fix being done to the money arriving",
    },
    {
      label: "Fixes done",
      value: String(data.fixes.done),
      hint: `${data.fixes.toDo} on your to-do list · ${data.fixes.waiting} waiting for approval`,
    },
  ];
  const biggest = Math.max(1, ...data.stuckByCause.map((c) => c.total));

  return (
    <>
      <h2 className="mt-8 mb-3 text-lg font-semibold">Recovery</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <p className="text-sm text-slate-500">{c.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{c.value}</p>
            <p className="mt-1 text-xs text-slate-400">{c.hint}</p>
          </Card>
        ))}
      </div>

      {data.stuckByCause.length > 0 && (
        <Card className="mt-4">
          <p className="mb-3 text-sm font-medium">Why money is still stuck</p>
          <ul className="space-y-2.5">
            {data.stuckByCause.map((c) => {
              const label = c.cause === "NOT_DIAGNOSED" ? "Not diagnosed yet" : causeInfo[c.cause].label;
              return (
                <li key={c.cause} className="grid grid-cols-[10rem_1fr_7rem] items-center gap-3 text-sm">
                  <span className="truncate text-slate-700">
                    {label} <span className="text-xs text-slate-400">({c.count})</span>
                  </span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="block h-full rounded-full bg-blue-500"
                      style={{ width: `${Math.max(2, (c.total / biggest) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-slate-700">{formatMoney(c.total)}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}

export default function DashboardPage() {
  const summary = useApi<InvoiceSummary>("/invoices/summary");
  const all = useApi<InvoiceRow[]>("/invoices");
  const recovery = useApi<RecoveryNumbers>("/invoices/recovery");
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<PipelineStep[] | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  async function runFullCheck() {
    setRunning(true);
    setSteps(null);
    setRunError(null);
    try {
      const r = await apiFetch<{ steps: PipelineStep[] }>("/pipeline/run", { method: "POST" });
      setSteps(r.steps);
      await Promise.all([summary.reload(), all.reload(), recovery.reload()]);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Full check failed");
    } finally {
      setRunning(false);
    }
  }

  if (summary.loading && !summary.data) return <Loading />;
  if (summary.error || !summary.data) return <ErrorBox message={summary.error ?? "No data"} onRetry={summary.reload} />;

  const s = summary.data.byStatus;
  const openCount = OPEN_STATUSES.reduce((n, k) => n + s[k].count, 0);
  const openTotal = OPEN_STATUSES.reduce((n, k) => n + s[k].total, 0);

  const cards = [
    { label: "Stuck invoices", value: String(openCount), hint: "Overdue and not yet resolved" },
    { label: "Money stuck", value: formatMoney(openTotal), hint: "Total of open invoices" },
    { label: "Waiting for your approval", value: String(s.AWAITING_APPROVAL.count), hint: "Fixes ready to run" },
    { label: "Recovered", value: formatMoney(s.RESOLVED.total), hint: `${s.RESOLVED.count} ${s.RESOLVED.count === 1 ? "invoice" : "invoices"} resolved` },
  ];

  const open = (all.data ?? []).filter((r) => r.status !== "RESOLVED");

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Where your overdue invoices stand right now"
        action={
          <Button onClick={runFullCheck} disabled={running}>
            {running ? "Running full check…" : "Run full check"}
          </Button>
        }
      />

      {(steps || runError) && (
        <Card className="mb-6">
          <p className="mb-2 text-sm font-medium">Full check</p>
          {runError && <p className="text-sm text-red-600">{runError}</p>}
          {steps && (
            <ul className="space-y-1 text-sm">
              {steps.map((st) => (
                <li key={st.step} className={stepStyle[st.status].className}>
                  <span className="inline-block w-5 font-semibold">{stepStyle[st.status].icon}</span>
                  <span className="font-medium">{st.step}:</span> {st.message}
                </li>
              ))}
            </ul>
          )}
          {steps && s.AWAITING_APPROVAL.count > 0 && (
            <Link href="/approvals" className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline">
              Review fixes waiting for approval →
            </Link>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <p className="text-sm text-slate-500">{c.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{c.value}</p>
            <p className="mt-1 text-xs text-slate-400">{c.hint}</p>
          </Card>
        ))}
      </div>

      {recovery.data && <RecoverySection data={recovery.data} />}
      {recovery.error && <p className="mt-6 text-sm text-red-600">Recovery numbers: {recovery.error}</p>}

      <div className="mt-8 mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Most overdue</h2>
        <Link href="/invoices" className="text-sm font-medium text-blue-600 hover:underline">
          View all invoices →
        </Link>
      </div>
      {open.length > 0 ? (
        <InvoiceTable rows={[...open].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 5)} />
      ) : (
        !all.loading && (
          <p className="text-sm text-slate-500">No open invoices. Connect QuickBooks and click “Run full check”.</p>
        )
      )}
    </>
  );
}
