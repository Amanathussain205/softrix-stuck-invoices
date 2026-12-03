// Where a piece of evidence came from.
export const EVIDENCE_SOURCES = ["QUICKBOOKS", "ARIBA_PORTAL", "GMAIL"] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

// Documents a buyer may ask the supplier for.
export const DOCUMENT_TYPES = ["W9", "INSURANCE_CERTIFICATE", "PURCHASE_ORDER", "OTHER"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// Who did something, for the audit log.
export const AUDIT_ACTORS = ["SYSTEM", "SUPPLIER_USER"] as const;
export type AuditActor = (typeof AUDIT_ACTORS)[number];
