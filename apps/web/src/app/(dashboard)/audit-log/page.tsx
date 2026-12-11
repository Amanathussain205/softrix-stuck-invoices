"use client";

import { useMemo, useState } from "react";
import type { InvoiceCause } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import type { AuditRow } from "@/lib/api";
import { humanize, plural } from "@/lib/format";
import { describeImportRange } from "@/lib/import-range";
import type { ImportRangeSetting } from "@softrix/shared";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";
import { causeInfo } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

type Who = "ALL" | "SUPPLIER_USER" | "SYSTEM";

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const cause = (v: unknown) => (typeof v === "string" && v in causeInfo ? `“${causeInfo[v as InvoiceCause].label}”` : str(v));
const inv = (d: Record<string, unknown>) => (d.invoiceNumber ? ` for invoice ${str(d.invoiceNumber)}` : "");

// One plain sentence per entry, instead of the raw record.
function describe(row: AuditRow): { text: string; icon: IconName } {
  const d = row.details ?? {};
  switch (row.action) {
    case "LOGGED_IN":
      return { text: "Logged in", icon: "user" };
    case "QUICKBOOKS_CONNECTED":
      return { text: "Connected QuickBooks", icon: "plug" };
    case "GMAIL_CONNECTED":
      return { text: `Connected Gmail${d.email ? ` (${str(d.email)})` : ""}`, icon: "plug" };
    case "QUICKBOOKS_SYNC":
      return {
        text:
          `Synced QuickBooks: ${plural(Number(d.overdueFound ?? 0), "overdue invoice")}, ${str(d.newlyAdded ?? 0)} new, ${str(d.markedResolved ?? 0)} now paid` +
          (Number(d.hidden ?? 0) > 0 ? `, ${str(d.hidden)} hidden (outside your time range)` : ""),
        icon: "refresh",
      };
    case "QUICKBOOKS_IMPORT_RANGE_CHANGED":
      return { text: `Changed which QuickBooks invoices to bring in: ${describeImportRange(d as unknown as ImportRangeSetting).toLowerCase()}`, icon: "clock" };
    case "GMAIL_SEARCH":
      return { text: `Searched Gmail: ${str(d.newEvidence ?? 0)} new emails saved`, icon: "mail" };
    case "ARIBA_CHECK":
      return { text: `Checked Ariba (${str(d.mode ?? "demo")} data) for ${plural(Number(d.invoicesChecked ?? 0), "invoice")}`, icon: "search" };
    case "DIAGNOSE_RUN":
      return { text: `Diagnosed invoices: ${str(d.diagnosed ?? 0)} diagnosed, ${str(d.needsHuman ?? 0)} need a person`, icon: "sparkle" };
    case "INVOICE_DIAGNOSED":
      return { text: `Found the cause${inv(d)}: ${cause(d.cause)}`, icon: "sparkle" };
    case "FULL_CHECK_RUN":
      return { text: "Ran a full check", icon: "refresh" };
    case "FIX_PREPARED":
      return { text: `Prepared a fix${inv(d)}`, icon: "approve" };
    case "FIX_EDITED":
      return { text: `Edited the fix${inv(d)}`, icon: "edit" };
    case "FIX_APPROVED":
      return { text: `Approved the fix${inv(d)}`, icon: "check" };
    case "FIX_REJECTED":
      return { text: `Rejected the fix${inv(d)}${d.reason ? `: “${str(d.reason)}”` : ""}`, icon: "close" };
    case "FIX_COMPLETED":
      return { text: `Marked the fix${inv(d)} as done`, icon: "check" };
    case "FIX_SUPERSEDED":
      return { text: `Replaced the fix${inv(d)}, because the cause changed to ${cause(d.newCause)}`, icon: "refresh" };
    case "CAUSE_CONFIRMED":
      return { text: `Confirmed the cause${inv(d)}: ${cause(d.cause)}`, icon: "check" };
    case "CAUSE_CORRECTED":
      return { text: `Changed the cause${inv(d)} from ${cause(d.oldCause)} to ${cause(d.cause)}`, icon: "edit" };
    case "DOCUMENT_UPLOADED":
      return { text: `Uploaded ${str(d.fileName)}`, icon: "upload" };
    case "DOCUMENT_DELETED":
      return { text: `Deleted ${str(d.fileName)}`, icon: "trash" };
    case "GMAIL_DRAFT_CREATED":
      return { text: `Saved the buyer email${inv(d)} as a Gmail draft`, icon: "mail" };
    case "PLAN_REQUESTED":
      return {
        text: `Requested the ${humanize(str(d.plan))} plan (${str(d.billing).toLowerCase()}, ${str(d.currency)})`,
        icon: "tag",
      };
    default:
      return { text: humanize(row.action), icon: "history" };
  }
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export default function ActivityPage() {
  const { data, error, loading, reload } = useApi<AuditRow[]>("/audit");
  const [who, setWho] = useState<Who>("ALL");

  const days = useMemo(() => {
    const rows = (data ?? []).filter((r) => who === "ALL" || r.actor === who);
    const groups: { day: string; rows: AuditRow[] }[] = [];
    for (const r of rows) {
      const day = dayLabel(r.createdAt);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.rows.push(r);
      else groups.push({ day, rows: [r] });
    }
    return groups;
  }, [data, who]);

  const filters: [Who, string][] = [
    ["ALL", "Everything"],
    ["SUPPLIER_USER", "By you"],
    ["SYSTEM", "By the assistant"],
  ];

  return (
    <>
      <PageHeader title="Activity" subtitle="Everything you and the assistant have done, newest first. Entries are never edited or removed." />

      <div className="mb-5 inline-flex gap-1 rounded-xl border border-line bg-surface p-1 shadow-card" role="tablist" aria-label="Who">
        {filters.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={who === key}
            onClick={() => setWho(key)}
            className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
              who === key ? "bg-brand font-medium text-brand-fg" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data && <Loading rows={6} />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && days.length === 0 && (
        <EmptyState icon="history" title="No activity yet">
          Actions appear here as soon as you or the assistant do something.
        </EmptyState>
      )}

      <div className="space-y-8">
        {days.map((g) => (
          <section key={g.day} aria-label={g.day}>
            <h2 className="mb-2 text-sm font-semibold text-ink-2">{g.day}</h2>
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {g.rows.map((row) => {
                  const { text, icon } = describe(row);
                  const byYou = row.actor === "SUPPLIER_USER";
                  return (
                    <li key={row.id} className="flex items-start gap-3 px-5 py-3">
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          byYou ? "bg-info-bg text-info" : "bg-neutral-bg text-ink-2"
                        }`}
                        title={byYou ? "You" : "The assistant"}
                      >
                        <Icon name={icon} size={14} />
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <p>
                          <span className="font-medium">{byYou ? "You" : "Assistant"}</span>{" "}
                          <span className="text-ink-2">{text.charAt(0).toLowerCase() + text.slice(1)}</span>
                        </p>
                      </div>
                      <time dateTime={row.createdAt} className="num shrink-0 text-xs text-ink-3">
                        {new Date(row.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))}
      </div>
      {data && data.length >= 100 && <p className="mt-4 text-sm text-ink-3">Showing the latest 100 entries.</p>}
    </>
  );
}
