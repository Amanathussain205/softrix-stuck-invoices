// Which QuickBooks invoices a supplier wants the app to bring in.
// The app only ever brings in invoices that are unpaid and past their due date;
// this setting narrows that down to a time range the supplier picks.
export const IMPORT_PRESETS = ["ALL", "LAST_30_DAYS", "LAST_90_DAYS", "CUSTOM"] as const;
export type ImportPreset = (typeof IMPORT_PRESETS)[number];

// What the range is measured on: the date printed on the invoice, or when it was added to QuickBooks.
export const IMPORT_BASES = ["INVOICE_DATE", "ADDED_TO_QUICKBOOKS"] as const;
export type ImportBasis = (typeof IMPORT_BASES)[number];

export interface ImportRangeSetting {
  preset: ImportPreset;
  basis: ImportBasis;
  from: string | null; // YYYY-MM-DD, only for CUSTOM
  to: string | null; // YYYY-MM-DD, only for CUSTOM (inclusive)
  timeZone: string; // the supplier's time zone, e.g. Asia/Karachi; days start at midnight there
}
