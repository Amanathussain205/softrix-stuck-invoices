// Stages an invoice moves through.
export const INVOICE_STATUSES = [
  "OVERDUE",           // found in QuickBooks sync
  "INVESTIGATING",     // checking Ariba + Gmail
  "DIAGNOSED",         // cause decided
  "AWAITING_APPROVAL", // fix prepared, waiting for supplier
  "FIX_IN_PROGRESS",   // fix being carried out
  "RESOLVED",          // paid / unstuck
  "NEEDS_HUMAN",       // unknown cause or fix failed
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

// Stages a prepared fix moves through.
export const FIX_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "EXECUTED",
  "FAILED",
  "SUPERSEDED", // replaced by a newer fix because new evidence changed the cause
] as const;

export type FixStatus = (typeof FIX_STATUSES)[number];
