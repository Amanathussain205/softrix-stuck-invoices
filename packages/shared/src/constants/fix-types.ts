import { InvoiceCause } from "./invoice-causes";

// The fixes the tool can prepare and carry out.
export const FIX_TYPES = [
  "CREATE_ARIBA_INVOICE",
  "RESUBMIT_CORRECTED",
  "ATTACH_DOCUMENT",
  "NUDGE_APPROVER",
  "PAYMENT_REMINDER",
  "ANSWER_DISPUTE",
] as const;

export type FixType = (typeof FIX_TYPES)[number];

// Which fix goes with which cause.
export const CAUSE_TO_FIX: Record<InvoiceCause, FixType | null> = {
  NOT_IN_ARIBA: "CREATE_ARIBA_INVOICE",
  REJECTED_IN_ARIBA: "RESUBMIT_CORRECTED",
  MISSING_DOCUMENT: "ATTACH_DOCUMENT",
  PENDING_APPROVAL: "NUDGE_APPROVER",
  APPROVED_NOT_PAID: "PAYMENT_REMINDER",
  DISPUTED: "ANSWER_DISPUTE",
  UNKNOWN: null, // a human has to look at it
};
