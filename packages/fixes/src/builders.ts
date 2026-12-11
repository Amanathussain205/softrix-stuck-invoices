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

// What the buyer's words are about, so the steps fit the actual problem.
// Reads the quotes the diagnosis cited (Ariba comment or buyer email).
type RejectReason = "AMOUNT" | "QUANTITY" | "MISSING_PO" | "OTHER";
type DisputeTopic = "QUANTITY" | "HOURS" | "PRICE" | "QUALITY" | "OTHER";

function evidenceText(ctx: FixContext): string {
  return ctx.citedText.join(" ");
}

export function rejectReason(ctx: FixContext): RejectReason {
  const t = evidenceText(ctx);
  if (/\b(po|purchase order)\b[^.]{0,30}\b(missing|not (included|provided|shown)|no po)\b|\bmissing\b[^.]{0,30}\b(po|purchase order)\b|\bno po\b/i.test(t)) return "MISSING_PO";
  if (/\b(amount|price|total|higher|exceeds?|more than|over (the )?(po|budget))\b/i.test(t)) return "AMOUNT";
  if (/\b(quantit(y|ies)|units?|items?)\b/i.test(t)) return "QUANTITY";
  return "OTHER";
}

export function disputeTopic(ctx: FixContext): DisputeTopic {
  const t = evidenceText(ctx);
  if (/\b(quantit(y|ies)|units?|items?|deliver(y|ed)|shipment|received)\b/i.test(t)) return "QUANTITY";
  if (/\b(hours?|timesheets?|time sheet)\b/i.test(t)) return "HOURS";
  if (/\b(price|rate|amount|overbill\w*|overcharg\w*|quote)\b/i.test(t)) return "PRICE";
  if (/\b(quality|damaged|defect\w*|incomplete|not (what we|as) (ordered|agreed))\b/i.test(t)) return "QUALITY";
  return "OTHER";
}

// A PO number the buyer mentioned (e.g. "PO-5520"), for when the invoice itself has none.
function poFromEvidence(ctx: FixContext): string | null {
  return evidenceText(ctx).match(/\bPO[-\s#]?\d+\b/i)?.[0] ?? null;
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

  RESUBMIT_CORRECTED: (ctx) => {
    const reason = rejectReason(ctx);
    const po = ctx.poNumber ?? poFromEvidence(ctx);
    const poText = po ? (/^po/i.test(po) ? po : `PO ${po}`) : "the PO";

    const fixSteps: Record<RejectReason, string[]> = {
      AMOUNT: [
        `Compare invoice ${ctx.invoiceNumber} (${money(ctx.amount, ctx.currency)}) with ${poText}: the buyer says the amount is higher than the PO allows`,
        `Correct the amount to match ${poText}, or ask the buyer to raise ${poText} to cover the difference`,
      ],
      QUANTITY: [
        `Check the quantity on invoice ${ctx.invoiceNumber} against ${poText} and what was delivered`,
        "Correct the quantity (and the total) to match",
      ],
      MISSING_PO: [
        po ? `Add the correct PO number (${po}) to the invoice` : "Add the correct PO number to the invoice",
      ],
      OTHER: [
        po ? `Add the correct PO number (${po}) and fix the rejected fields` : "Add the correct PO number and fix the rejected fields",
      ],
    };
    const needs: Record<RejectReason, string | undefined> = {
      AMOUNT: `The approved amount on ${poText}, or the buyer's agreement to raise it`,
      QUANTITY: "The delivered quantity, from the delivery note",
      MISSING_PO: po ? undefined : "The correct PO number for this invoice",
      OTHER: po ? undefined : "The correct PO number for this invoice",
    };
    const fixed: Record<RejectReason, string> = {
      AMOUNT: `We have corrected the amount so it matches ${poText} and resubmitted it in Ariba.`,
      QUANTITY: "We have corrected the quantity to match what was delivered and resubmitted it in Ariba.",
      MISSING_PO: `We have added ${po ? `PO number ${po}` : "the PO number"} and resubmitted it in Ariba.`,
      OTHER: "We have corrected it and resubmitted it in Ariba.",
    };

    return {
      type: "RESUBMIT_CORRECTED",
      summary: `Correct and resubmit invoice ${ctx.invoiceNumber} — ${ctx.customerName} rejected it.`,
      payload: {
        steps: [
          `Log in to Ariba and open the rejected invoice ${ctx.invoiceNumber}`,
          ...fixSteps[reason],
          "Resubmit the corrected invoice in Ariba",
          "Send the email below to the buyer",
        ],
        needsFromSupplier: needs[reason],
        email: {
          to: ctx.customerEmail,
          subject: `Corrected invoice ${ctx.invoiceNumber} resubmitted`,
          body:
            `Hello ${ctx.customerName} team,\n\n` +
            `Thank you for letting us know about the issue with ${ref(ctx)}. ` +
            `${fixed[reason]} ` +
            `Please let us know if anything else is needed so it can be approved for payment.` +
            signOff(ctx),
        },
      },
    };
  },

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
    const topic = disputeTopic(ctx);
    const prepare: Record<DisputeTopic, string[]> = {
      QUANTITY: [
        "Find the signed delivery note or proof of delivery for this invoice",
        "Check the billed quantity against what was delivered. If the buyer is right, issue a credit note for the difference",
      ],
      HOURS: ["Prepare a breakdown of the hours billed, with the timesheets"],
      PRICE: ["Find the agreed price or rate (quote, contract or PO) and check it against the invoice"],
      QUALITY: ["Gather proof of the work delivered (photos, sign-off or acceptance email) and offer a fix if something was wrong"],
      OTHER: ["Prepare what they asked for"],
    };
    const needs: Record<DisputeTopic, string> = {
      QUANTITY: "The signed delivery note or proof of delivery",
      HOURS: "The timesheets for the hours billed",
      PRICE: "The agreed quote, contract or PO price",
      QUALITY: "Proof the work was delivered as agreed",
      OTHER: "The details or documents the buyer asked for",
    };
    const attached: Record<DisputeTopic, string> = {
      QUANTITY: "Please find attached the signed delivery note showing the quantity delivered.",
      HOURS: "Please find attached a breakdown of the hours billed, with the timesheets.",
      PRICE: "Please find attached the agreed pricing for this work.",
      QUALITY: "Please find attached the sign-off and details of the work delivered.",
      OTHER: "Please find the requested details attached.",
    };
    return {
      type: "ANSWER_DISPUTE",
      summary: `Answer ${ctx.customerName}'s question about invoice ${ctx.invoiceNumber} so they can process it.`,
      payload: {
        steps: ["Read the buyer's question below", ...prepare[topic], "Send the email below with those details attached"],
        needsFromSupplier: needs[topic],
        email: {
          to: ctx.customerEmail,
          subject: `Re: invoice ${ctx.invoiceNumber}`,
          body:
            `Hello ${ctx.customerName} team,\n\n` +
            `Thank you for your message about ${ref(ctx)}.` +
            (question ? ` You asked: "${question}"\n\n` : "\n\n") +
            `${attached[topic]} If anything is still unclear, let us know and we will ` +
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
