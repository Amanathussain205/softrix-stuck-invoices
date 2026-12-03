import { FixType } from "../constants/fix-types";
import { FixStatus } from "../constants/statuses";

export interface Fix {
  id: string;
  invoiceId: string;
  type: FixType;
  status: FixStatus;
  summary: string; // plain-English text shown to the supplier for approval
  createdAt: string;
  approvedAt?: string;
  executedAt?: string;
  error?: string;
}
