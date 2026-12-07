import { CAUSE_TO_FIX, FixType, InvoiceCause } from "@softrix/shared";

// Everything a builder needs to write the fix.
export interface FixContext {
  invoiceNumber: string;
  amount: number;
  currency: string;
  dueDate: string; // ISO date
  daysOverdue: number;
  customerName: string;
  customerEmail: string | null;
  poNumber: string | null;
  supplierName: string;
  aribaInvoiceId: string | null;
  citedText: string[]; // why we think the invoice is stuck
  hasW9OnFile: boolean;
}

export interface EmailDraft {
  to: string | null;
  subject: string;
  body: string;
}

export interface ProposedFix {
  type: FixType;
  summary: string; // one line the supplier reads before approving
  payload: {
    steps: string[]; // the to-do list, in order (done by the supplier until automation exists)
    email?: EmailDraft; // message for the buyer, if the fix includes one
    needsFromSupplier?: string; // something the supplier must provide first
  };
}

function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

function signOff(ctx: FixContext): string {
  return `\n\nThank you,\n${ctx.supplierName} — Accounts Receivable`;
}

function ref(ctx: FixContext): string {
  const po = ctx.poNumber ? (/^po/i.test(ctx.poNumber) ? `, ${ctx.poNumber}` : `, PO ${ctx.poNumber}`) : "";
  return `invoice ${ctx.invoiceNumber} (${money(ctx.amount, ctx.currency)}${po})`;
}

// One builder per fix type.
const BUILDERS: Record<FixType, (ctx: FixContext) => ProposedFix> = {
  CREATE_ARIBA_INVOICE: (ctx) => ({
    type: "CREATE_ARIBA_INVOICE",
    summary: `Create invoice ${ctx.invoiceNumber} in ${ctx.customerName}'s Ariba account — the buyer never received it.`,
    payload: {
      steps: [
        `Log in to Ariba (supplier.ariba.com) and open ${ctx.customerName}`,
        `Create invoice ${ctx.invoiceNumber} for ${money(ctx.amount, ctx.currency)} against ${ctx.poNumber ? `PO ${ctx.poNumber}` : "the matching PO"}`,
        "Attach the QuickBooks invoice PDF and submit it",
        "Send the email below to the buyer",
      ],
      email: {
        to: ctx.customerEmail,
        subject: `Invoice ${ctx.invoiceNumber} submitted in Ariba`,
        body:
          `Hello ${ctx.customerName} team,\n\n` +
          `We noticed ${ref(ctx)} was not in your Ariba system, so we have now submitted it there. ` +
          `It was due on ${ctx.dueDate} and is ${ctx.daysOverdue} days overdue. ` +
          `Could you please confirm you can see it and let us know the expected payment date?` +
          signOff(ctx),
      },
    },
  }),

  RESUBMIT_CORRECTED: (ctx) => ({
    type: "RESUBMIT_CORRECTED",
    summary: `Correct and resubmit invoice ${ctx.invoiceNumber} — ${ctx.customerName} rejected it.`,
    payload: {
      steps: [
        `Log in to Ariba and open the rejected invoice ${ctx.invoiceNumber}`,
        ctx.poNumber
          ? `Add the correct PO number (${ctx.poNumber}) and fix the rejected fields`
          : "Add the correct PO number and fix the rejected fields",
        "Resubmit the corrected invoice in Ariba",
        "Send the email below to the buyer",
      ],
      needsFromSupplier: ctx.poNumber ? undefined : "The correct PO number for this invoice",
      email: {
        to: ctx.customerEmail,
        subject: `Corrected invoice ${ctx.invoiceNumber} resubmitted`,
        body:
          `Hello ${ctx.customerName} team,\n\n` +
          `Thank you for letting us know about the issue with ${ref(ctx)}. ` +
          `We have corrected it and resubmitted it in Ariba. ` +
          `Please let us know if anything else is needed so it can be approved for payment.` +
          signOff(ctx),
      },
    },
  }),

  ATTACH_DOCUMENT: (ctx) => ({
    type: "ATTACH_DOCUMENT",
    summary: `Send the requested document (W-9) to ${ctx.customerName} so invoice ${ctx.invoiceNumber} can be paid.`,
    payload: {
      steps: [
        ctx.hasW9OnFile ? "Download the W-9 already on file" : "Prepare a signed, up-to-date W-9",
        `Log in to Ariba and attach it to invoice ${ctx.invoiceNumber}`,
        "Send the email below to the buyer, with the W-9 attached",
      ],
      needsFromSupplier: ctx.hasW9OnFile ? undefined : "A signed W-9 (none is on file yet)",
      email: {
        to: ctx.customerEmail,
        subject: `W-9 for invoice ${ctx.invoiceNumber}`,
        body:
          `Hello ${ctx.customerName} team,\n\n` +
          `As requested, please find our signed W-9 attached for ${ref(ctx)}. ` +
          `We have also added it to the invoice in Ariba. ` +
          `Could you please release the invoice for processing?` +
          signOff(ctx),
      },
    },
  }),

  NUDGE_APPROVER: (ctx) => ({
    type: "NUDGE_APPROVER",
    summary: `Send a polite reminder — invoice ${ctx.invoiceNumber} is waiting for approval at ${ctx.customerName}.`,
    payload: {
      steps: ["Send the reminder email below to the buyer's accounts payable team"],
      email: {
        to: ctx.customerEmail,
        subject: `Approval reminder: invoice ${ctx.invoiceNumber}`,
        body:
          `Hello ${ctx.customerName} team,\n\n` +
          `I hope you are well. ${ref(ctx).charAt(0).toUpperCase() + ref(ctx).slice(1)} is showing as pending approval ` +
          `and is now ${ctx.daysOverdue} days past its due date (${ctx.dueDate}). ` +
          `Could you please check with the approver, or let us know if anything is needed from our side?` +
          signOff(ctx),
      },
    },
  }),

  ANSWER_DISPUTE: (ctx) => {
    const question = ctx.citedText[0];
    return {
      type: "ANSWER_DISPUTE",
      summary: `Answer ${ctx.customerName}'s question about invoice ${ctx.invoiceNumber} so they can process it.`,
      payload: {
        steps: [
          "Read the buyer's question below",
          "Prepare what they asked for (for example a breakdown of hours, timesheets or delivery proof)",
          "Send the email below with those details attached",
        ],
        needsFromSupplier: "The details or documents the buyer asked for",
        email: {
          to: ctx.customerEmail,
          subject: `Re: invoice ${ctx.invoiceNumber}`,
          body:
            `Hello ${ctx.customerName} team,\n\n` +
            `Thank you for your message about ${ref(ctx)}.` +
            (question ? ` You asked: "${question}"\n\n` : "\n\n") +
            `Please find the requested details attached. If anything is still unclear, let us know and we will ` +
            `sort it out quickly so the invoice can be processed. It is now ${ctx.daysOverdue} days past its due date.` +
            signOff(ctx),
        },
      },
    };
  },

  PAYMENT_REMINDER: (ctx) => ({
    type: "PAYMENT_REMINDER",
    summary: `Ask ${ctx.customerName} for the payment date — invoice ${ctx.invoiceNumber} is approved but unpaid.`,
    payload: {
      steps: ["Send the email below asking for the payment date", "Note the payment date the buyer replies with (optional)"],
      email: {
        to: ctx.customerEmail,
        subject: `Payment date for invoice ${ctx.invoiceNumber}`,
        body:
          `Hello ${ctx.customerName} team,\n\n` +
          `Thank you for approving ${ref(ctx)}. It is now ${ctx.daysOverdue} days past its due date and we have not ` +
          `received payment yet. Could you please share the scheduled payment date or a remittance advice?` +
          signOff(ctx),
      },
    },
  }),
};

// The fix for a cause, or null when a person has to decide (cause UNKNOWN).
export function buildFix(cause: InvoiceCause, ctx: FixContext): ProposedFix | null {
  const type = CAUSE_TO_FIX[cause];
  return type ? BUILDERS[type](ctx) : null;
}
