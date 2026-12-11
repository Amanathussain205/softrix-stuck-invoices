// What the Ariba supplier portal shows for one invoice.
export type AribaPortalStatus = "NOT_FOUND" | "SENT" | "AWAITING_APPROVAL" | "ON_HOLD" | "REJECTED" | "APPROVED" | "PAID";

export interface AribaInvoiceView {
  invoiceNumber: string;
  found: boolean;
  status: AribaPortalStatus;
  aribaInvoiceId: string | null;
  buyerComment: string | null; // text the buyer wrote, e.g. the rejection reason
  statusDate: Date | null;
}

// Anything that can look up an invoice in Ariba. Today: the demo portal below.
// Later: the real portal, driven with Playwright and the dedicated Ariba user.
export interface AribaPortal {
  readonly mode: "demo" | "live";
  lookupInvoice(invoiceNumber: string, poNumber: string | null): Promise<AribaInvoiceView>;
}

// Fixed answers for the test invoices, so the demo matches the test emails in Gmail.
const DEMO_INVOICES: Record<string, Omit<AribaInvoiceView, "invoiceNumber" | "found" | "aribaInvoiceId" | "statusDate">> = {
  "1024": { status: "REJECTED", buyerComment: "Rejected by buyer because the PO number is missing on the invoice." },
  "1021": { status: "ON_HOLD", buyerComment: "On hold. Please upload an updated W-9 form before this invoice can be processed." },
  "1022": { status: "AWAITING_APPROVAL", buyerComment: "Invoice is pending approval with the Finance Manager." },
  // Demo invoices made by `npm run demo:invoices`, one for each cause.
  "2041": { status: "ON_HOLD", buyerComment: "Buyer disputes the hours billed: our timesheet does not match the 60 hours on this invoice." },
  "2042": { status: "ON_HOLD", buyerComment: "On hold until a current certificate of insurance is uploaded to the supplier profile." },
  "2043": { status: "REJECTED", buyerComment: "Rejected: the invoice amount is higher than purchase order PO-7781 allows." },
  "2044": { status: "APPROVED", buyerComment: "Invoice approved on Net 30 terms; payment is scheduled for the next payment run." },
  "2045": { status: "NOT_FOUND", buyerComment: null },
  "2046": { status: "AWAITING_APPROVAL", buyerComment: "Invoice is waiting for approval from the regional director." },
  // Evaluation invoices, created by hand in the QuickBooks sandbox on 11 Dec 2026: one for each cause.
  "1047": { status: "ON_HOLD", buyerComment: "Buyer disputes the quantity: the delivery note shows 32 units, but this invoice bills 40 units." },
  "1048": { status: "ON_HOLD", buyerComment: "On hold. Please upload a current W-9 form before this invoice can be processed." },
  "1049": { status: "REJECTED", buyerComment: "Rejected: the invoice amount is higher than purchase order PO-5520 allows." },
  "1050": { status: "APPROVED", buyerComment: "Invoice approved on Net 30 terms; payment is scheduled for the next payment run." },
  "1051": { status: "NOT_FOUND", buyerComment: null },
};

function digits(invoiceNumber: string): string {
  return invoiceNumber.replace(/\D/g, "");
}

// Demo portal: no real Ariba account needed. Results are made up but always the
// same for the same invoice number, so the demo is repeatable.
export class DemoAribaPortal implements AribaPortal {
  readonly mode = "demo" as const;

  async lookupInvoice(invoiceNumber: string): Promise<AribaInvoiceView> {
    const num = digits(invoiceNumber);
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    const fixed = DEMO_INVOICES[num];

    let view: Omit<AribaInvoiceView, "invoiceNumber" | "found" | "aribaInvoiceId" | "statusDate">;
    if (fixed) {
      view = fixed;
    } else {
      // Everything else gets one of three common situations, picked from the number.
      const pick = Number(num || "0") % 3;
      view =
        pick === 0
          ? { status: "APPROVED", buyerComment: "Invoice approved and scheduled for the next payment run." }
          : pick === 1
            ? { status: "NOT_FOUND", buyerComment: null }
            : { status: "AWAITING_APPROVAL", buyerComment: "Invoice is awaiting approval by the buyer's approver." };
    }

    const found = view.status !== "NOT_FOUND";
    return {
      invoiceNumber,
      found,
      status: view.status,
      buyerComment: view.buyerComment,
      aribaInvoiceId: found ? `AN-DEMO-${num || invoiceNumber}` : null,
      statusDate: found ? daysAgo(3) : null,
    };
  }
}

// Which portal to use. Only the demo exists until there is an Ariba test account.
export function aribaPortalFromEnv(): AribaPortal {
  const mode = (process.env.ARIBA_MODE ?? "demo").toLowerCase();
  if (mode !== "demo") {
    throw new Error(`ARIBA_MODE=${mode} is not built yet. Use ARIBA_MODE=demo until an Ariba test account is available.`);
  }
  return new DemoAribaPortal();
}
