import { pgEnum } from "drizzle-orm/pg-core";
import {
  INVOICE_CAUSES,
  FIX_TYPES,
  INVOICE_STATUSES,
  FIX_STATUSES,
  CONNECTION_PROVIDERS,
  CONNECTION_STATUSES,
  EVIDENCE_SOURCES,
  DOCUMENT_TYPES,
  AUDIT_ACTORS,
  PLAN_IDS,
} from "@softrix/shared";

// Postgres enums built from the shared lists, so the database and the code
// can never disagree on spelling.
export const invoiceCauseEnum = pgEnum("invoice_cause", INVOICE_CAUSES);
export const fixTypeEnum = pgEnum("fix_type", FIX_TYPES);
export const invoiceStatusEnum = pgEnum("invoice_status", INVOICE_STATUSES);
export const fixStatusEnum = pgEnum("fix_status", FIX_STATUSES);
export const connectionProviderEnum = pgEnum("connection_provider", CONNECTION_PROVIDERS);
export const connectionStatusEnum = pgEnum("connection_status", CONNECTION_STATUSES);
export const evidenceSourceEnum = pgEnum("evidence_source", EVIDENCE_SOURCES);
export const documentTypeEnum = pgEnum("document_type", DOCUMENT_TYPES);
export const auditActorEnum = pgEnum("audit_actor", AUDIT_ACTORS);
export const planEnum = pgEnum("plan", PLAN_IDS);
