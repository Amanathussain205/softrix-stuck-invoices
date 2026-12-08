"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { InvoiceStatus } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import { apiFetch, type DiagnoseResult, type InvoiceRow } from "@/lib/api";
import { formatMoney, plural } from "@/lib/format";
import { InvoiceTable, type SortKey } from "@/components/invoices/InvoiceTable";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";

// Same groups as the money route on the dashboard.
const FILTERS: { key: string; label: string; statuses: InvoiceStatus[] | null }[] = [
  { key: "open", label: "Still owed", statuses: ["OVERDUE", "INVESTIGATING", "NEEDS_HUMAN", "DIAGNOSED", "AWAITING_APPROVAL", "FIX_IN_PROGRESS"] },
  { key: "found", label: "Not looked at yet", statuses: ["OVERDUE", "INVESTIGATING"] },
  { key: "human", label: "Needs a person", statuses: ["NEEDS_HUMAN"] },
  { key: "you", label: "Waiting for you", statuses: ["DIAGNOSED", "AWAITING_APPROVAL"] },
  { key: "underway", label: "Fix under way", statuses: ["FIX_IN_PROGRESS"] },
  { key: "paid", label: "Paid", statuses: ["RESOLVED"] },
  { key: "all", label: "All", statuses: null },
];

function sortRows(rows: InvoiceRow[], sort: { key: SortKey; desc: boolean }) {
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = a[sort.key];
    const y = b[sort.key];
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
    return String(x).localeCompare(String(y)) * dir;
  });
}

function InvoicesView() {
  const router = useRouter();
  const params = useSearchParams();
  const stage = FILTERS.some((f) => f.key === params.get("stage")) ? params.get("stage")! : "open";
  const filter = FILTERS.find((f) => f.key === stage)!;

  const { data, error, loading, reload } = useApi<InvoiceRow[]>("/invoices");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "daysOverdue", desc: true });
  const [diagnosing, setDiagnosing] = useState(false);
  const toast = useToast();

  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((f) => [f.key, (data ?? []).filter((r) => !f.statuses || f.statuses.includes(r.status)).length]),
      ),
    [data],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = (data ?? []).filter(
      (r) =>
        (!filter.statuses || filter.statuses.includes(r.status)) &&
        (!q || r.invoiceNumber.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q)),
    );
    return sortRows(matching, sort);
  }, [data, filter, query, sort]);

  const total = rows.reduce((n, r) => n + r.amount, 0);

  function onSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "customerName" && key !== "dueDate" }));
  }

  async function diagnoseNow() {
    setDiagnosing(true);
    try {
      const r = await apiFetch<DiagnoseResult>("/invoices/diagnose", { method: "POST" });
      const parts = [`${r.diagnosed} diagnosed`, `${r.needsHuman} need a person`, `${r.unchanged} unchanged`];
      if (r.aiUsed > 0) parts.push(`AI read ${plural(r.aiUsed, "invoice")}`);
      if (r.aiErrors > 0) toast.error("The AI could not read some invoices", r.aiError);
      toast.success(`Checked ${plural(r.invoicesChecked, "invoice")}`, parts.join(", ") + ".");
      await reload();
      announceChange();
    } catch (err) {
      toast.error("Diagnose failed", err instanceof Error ? err.message : undefined);
    } finally {
      setDiagnosing(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="Every overdue invoice found in QuickBooks, and why it is stuck."
        action={
          <Button onClick={diagnoseNow} loading={diagnosing} icon="sparkle" variant="secondary">
            {diagnosing ? "Diagnosing…" : "Diagnose now"}
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3">
        <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0" role="tablist" aria-label="Filter invoices">
          <div className="inline-flex gap-1 rounded-xl border border-line bg-surface p-1 shadow-card sm:flex-wrap">
            {FILTERS.map((f) => {
              const active = f.key === stage;
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => router.replace(f.key === "open" ? "/invoices" : `/invoices?stage=${f.key}`, { scroll: false })}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    active ? "bg-brand font-medium text-brand-fg" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                  }`}
                >
                  {f.label}
                  {data && (
                    <span className={`num text-xs ${active ? "opacity-80" : "text-ink-3"}`}>{counts[f.key]}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <label className="relative block sm:w-80">
          <span className="sr-only">Search invoices</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Invoice number or customer"
            className="h-10 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 text-sm placeholder:text-ink-3 focus:border-focus focus:outline-none"
          />
        </label>
      </div>

      {loading && !data && <Loading rows={6} />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && rows.length === 0 && (
        <EmptyState icon={query ? "search" : "invoice"} title={query ? "No invoices match your search" : `Nothing in “${filter.label}”`}>
          {query
            ? "Try another invoice number or customer name."
            : data.length === 0
              ? "Connect QuickBooks on the Connections page and run a full check from the dashboard."
              : "Pick another filter to see more invoices."}
        </EmptyState>
      )}

      {data && rows.length > 0 && (
        <>
          <InvoiceTable rows={rows} sort={sort} onSort={onSort} />
          <p className="num mt-3 text-right text-sm text-ink-2">
            {plural(rows.length, "invoice")}, {formatMoney(total)} in total
          </p>
        </>
      )}
    </>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<Loading rows={6} />}>
      <InvoicesView />
    </Suspense>
  );
}
