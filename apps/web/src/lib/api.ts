import type {
  InvoiceStatus,
  InvoiceCause,
  ConnectionProvider,
  ConnectionStatus,
  AuditActor,
  EvidenceSource,
  FixType,
  FixStatus,
  DocumentType,
} from "@softrix/shared";

// Shapes of what the API sends back.
export interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  currency: string;
  dueDate: string;
  daysOverdue: number;
  status: InvoiceStatus;
  lastSyncedAt: string | null;
  cause: InvoiceCause | null; // from the newest diagnosis, if any
  confidence: number | null;
}

export interface InvoiceSummary {
  byStatus: Record<InvoiceStatus, { count: number; total: number }>;
}

export interface RecoveryNumbers {
  recovered: { count: number; total: number };
  recoveredAfterFix: { count: number; total: number }; // paid after one of the assistant's fixes was done
  stillStuck: { count: number; total: number };
  recoveryRate: number | null; // 0 to 1, share of tracked overdue money that is now paid
  avgDaysFixToPaid: number | null;
  fixes: { done: number; toDo: number; waiting: number };
  stuckByCause: { cause: InvoiceCause | "NOT_DIAGNOSED"; count: number; total: number }[];
}

export interface SetCauseResult {
  cause: InvoiceCause;
  action: "confirmed" | "corrected";
  fixReplaced: boolean;
  fixPrepared: boolean;
}

export interface DocumentRow {
  id: string;
  type: DocumentType;
  fileName: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface ConnectionRow {
  provider: ConnectionProvider;
  status: ConnectionStatus;
  accountLabel: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface SyncResult {
  overdueFound: number;
  newlyAdded: number;
  markedResolved: number;
  hidden: number; // still unpaid, but outside the chosen time range
}

export interface ImportRangeInfo {
  range: import("@softrix/shared").ImportRangeSetting | null; // null = not picked yet
  serverDefault: string | null; // QBO_IMPORT_FROM, used while range is null
}

export interface ImportRangePreview {
  inRange: number;
  newToApp: number;
  leaving: number;
}

export interface GmailSearchResult {
  invoicesSearched: number;
  emailsFound: number;
  newEvidence: number;
}

export interface DiagnoseResult {
  invoicesChecked: number;
  diagnosed: number;
  needsHuman: number;
  unchanged: number;
  aiUsed: number;
  aiErrors: number;
  aiError?: string;
  fixesReplaced: number;
}

export interface EvidenceItem {
  id: string;
  source: EvidenceSource;
  summary: string;
  excerpt: string | null;
  occurredAt: string | null;
  capturedAt: string;
}

export interface DiagnosisInfo {
  cause: InvoiceCause;
  confidence: number;
  citedText: string[];
  evidenceIds: string[];
  createdAt: string;
  method: "rules" | "ai" | "person"; // decided by fixed rules, by the AI, or by you
  reason: string | null; // AI's one-line explanation
  threshold: number; // below this, a person has to look at it
}

export interface InvoiceDetail extends InvoiceRow {
  quickbooksInvoiceId: string;
  archivedAt: string | null; // hidden: outside the QuickBooks time range picked on Connections
  aribaInvoiceId: string | null;
  customerEmail: string | null;
  poNumber: string | null;
  diagnosis: DiagnosisInfo | null;
  fixes: InvoiceFixItem[];
  evidence: EvidenceItem[];
}

export interface InvoiceFixItem {
  id: string;
  type: FixType;
  status: FixStatus;
  summary: string;
  error: string | null; // why it was replaced or rejected
  createdAt: string;
  executedAt: string | null;
}

export interface EmailDraft {
  to: string | null;
  subject: string;
  body: string;
}

export interface GmailDraftInfo {
  id: string;
  account: string; // the Gmail address it was saved in
  createdAt: string;
}

export interface FixPayload {
  steps?: string[];
  email?: EmailDraft;
  needsFromSupplier?: string;
  doneSteps?: number[]; // checklist steps ticked so far (approved fixes)
  editedAt?: string; // when you last changed it before approving
  gmailDraft?: GmailDraftInfo; // last draft saved in Gmail for this fix
  outcome?: { mode: string; message: string; executedAt: string };
}

export interface FixRow {
  id: string;
  invoiceId: string;
  type: FixType;
  status: FixStatus;
  summary: string;
  payload: FixPayload | null;
  error: string | null;
  createdAt: string;
  approvedAt: string | null;
  executedAt: string | null;
  invoiceNumber: string;
  amount: number;
  currency: string;
  customerName: string;
  cause: InvoiceCause | null;
  confidence: number | null;
  citedText: string[] | null;
}

export interface PrepareResult {
  invoicesChecked: number;
  prepared: number;
  skipped: number;
}

export interface AribaCheckResult {
  mode: "demo" | "live";
  invoicesChecked: number;
  found: number;
  notFound: number;
  newEvidence: number;
}

export interface PipelineStep {
  step: string;
  status: "done" | "skipped" | "failed";
  message: string;
}

export interface AuditRow {
  id: string;
  actor: AuditActor;
  action: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface Me {
  name: string;
  email: string;
  loginDisabled: boolean;
}

export interface PlanInfo {
  plan: import("@softrix/shared").PlanId;
  trial: { endsAt: string; daysLeft: number; ended: boolean } | null;
  usage: { openInvoices: number; limit: number | null };
}

// Every request goes to /api/..., which next.config.ts forwards to the API server.
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, cache: "no-store" });
  // Not logged in (or the session expired): go to the login page, then come back here.
  if (res.status === 401 && !path.startsWith("/auth/session") && typeof window !== "undefined") {
    const here = window.location.pathname + window.location.search;
    window.location.href = `/login?next=${encodeURIComponent(here)}`;
    return new Promise<T>(() => {}); // the page is leaving; never resolve
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

// Addresses the "Connect" buttons open (full page visits, not fetch).
export const QUICKBOOKS_CONNECT_URL = "/api/auth/quickbooks/connect";
export const GMAIL_CONNECT_URL = "/api/auth/google/connect";
