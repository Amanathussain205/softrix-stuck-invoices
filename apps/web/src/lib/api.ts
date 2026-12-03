import type { InvoiceStatus, ConnectionProvider, ConnectionStatus, AuditActor, EvidenceSource } from "@softrix/shared";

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
}

export interface InvoiceSummary {
  byStatus: Record<InvoiceStatus, { count: number; total: number }>;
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
}

export interface GmailSearchResult {
  invoicesSearched: number;
  emailsFound: number;
  newEvidence: number;
}

export interface EvidenceItem {
  id: string;
  source: EvidenceSource;
  summary: string;
  excerpt: string | null;
  occurredAt: string | null;
  capturedAt: string;
}

export interface InvoiceDetail extends InvoiceRow {
  quickbooksInvoiceId: string;
  aribaInvoiceId: string | null;
  customerEmail: string | null;
  poNumber: string | null;
  evidence: EvidenceItem[];
}

export interface AuditRow {
  id: string;
  actor: AuditActor;
  action: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

// Every request goes to /api/..., which next.config.ts forwards to the API server.
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

// Addresses the "Connect" buttons open (full page visits, not fetch).
export const QUICKBOOKS_CONNECT_URL = "/api/auth/quickbooks/connect";
export const GMAIL_CONNECT_URL = "/api/auth/google/connect";
