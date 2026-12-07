// Why an overdue invoice is stuck.
export const INVOICE_CAUSES = [
  "NOT_IN_ARIBA",      // invoice exists in QuickBooks but was never created in Ariba
  "REJECTED_IN_ARIBA", // buyer rejected it (wrong PO, wrong amount, etc.)
  "MISSING_DOCUMENT",  // buyer is waiting for a W-9 or another document
  "PENDING_APPROVAL",  // sitting with an approver in Ariba
  "APPROVED_NOT_PAID", // approved, but payment hasn't arrived
  "DISPUTED",          // buyer has the invoice but questions or disagrees with it (amount, hours, quality)
  "UNKNOWN",           // we couldn't work it out confidently
] as const;

export type InvoiceCause = (typeof INVOICE_CAUSES)[number];
