import { QboInvoice } from "../client/api";

// A QuickBooks invoice reshaped into the fields our database stores.
export interface MappedInvoice {
  quickbooksInvoiceId: string;
  invoiceNumber: string;
  amount: string; // Postgres numeric is passed as a string
  balance: string;
  currency: string;
  dueDate: string; // YYYY-MM-DD
  customer: {
    quickbooksCustomerId: string;
    name: string;
    email: string | null;
  };
}

export function mapQboInvoice(inv: QboInvoice): MappedInvoice {
  return {
    quickbooksInvoiceId: inv.Id,
    invoiceNumber: inv.DocNumber ?? inv.Id,
    amount: inv.TotalAmt.toFixed(2),
    balance: inv.Balance.toFixed(2),
    currency: inv.CurrencyRef?.value ?? "USD",
    dueDate: inv.DueDate ?? inv.TxnDate,
    customer: {
      quickbooksCustomerId: inv.CustomerRef.value,
      name: inv.CustomerRef.name ?? `Customer ${inv.CustomerRef.value}`,
      email: inv.BillEmail?.Address ?? null,
    },
  };
}
