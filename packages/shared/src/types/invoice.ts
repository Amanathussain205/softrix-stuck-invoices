import { InvoiceCause } from "../constants/invoice-causes";
import { InvoiceStatus } from "../constants/statuses";

export interface Invoice {
  id: string;
  quickbooksId: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  currency: string;
  dueDate: string; // ISO date, e.g. "2026-11-15"
  daysOverdue: number;
  status: InvoiceStatus;
  aribaInvoiceId?: string;
}

export interface Diagnosis {
  invoiceId: string;
  cause: InvoiceCause;
  confidence: number; // 0 to 1; below DIAGNOSIS_CONFIDENCE_THRESHOLD -> NEEDS_HUMAN
  evidence: string[]; // e.g. "Ariba status: Rejected - PO mismatch"
  diagnosedAt: string;
}
