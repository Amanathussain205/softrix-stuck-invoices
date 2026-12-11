import type { ImportBasis, ImportPreset, ImportRangeSetting } from "@softrix/shared";

// A YYYY-MM-DD day as "Dec 11, 2026". Read as a local day: new Date("2026-12-11") would be UTC
// midnight, which shows as Dec 10 for anyone west of London.
function formatDay(day: string | null): string {
  return day ? new Date(`${day}T00:00:00`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "—";
}

export const presetLabel: Record<ImportPreset, string> = {
  ALL: "All overdue invoices",
  LAST_30_DAYS: "Last 30 days",
  LAST_90_DAYS: "Last 90 days",
  CUSTOM: "Custom dates",
};

export const basisLabel: Record<ImportBasis, { label: string; hint: string }> = {
  INVOICE_DATE: { label: "Invoice date", hint: "The date printed on the invoice." },
  ADDED_TO_QUICKBOOKS: { label: "Date added to QuickBooks", hint: "When the invoice was created in QuickBooks." },
};

// "Invoices dated in the last 30 days", "Invoices added to QuickBooks from 11 Dec 2026 to 12 Dec 2026", ...
export function describeImportRange(r: ImportRangeSetting): string {
  if (r.preset === "ALL") return "All overdue invoices";
  const what = r.basis === "INVOICE_DATE" ? "Invoices dated" : "Invoices added to QuickBooks";
  if (r.preset === "LAST_30_DAYS") return `${what} in the last 30 days`;
  if (r.preset === "LAST_90_DAYS") return `${what} in the last 90 days`;
  if (r.from && r.to) return r.from === r.to ? `${what} on ${formatDay(r.from)}` : `${what} from ${formatDay(r.from)} to ${formatDay(r.to)}`;
  if (r.from) return `${what} on or after ${formatDay(r.from)}`;
  return `${what} on or before ${formatDay(r.to)}`;
}

// The time zone this browser is in, so "today" and "midnight" mean the supplier's own.
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
