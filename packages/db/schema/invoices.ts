import {
  pgTable,
  uuid,
  text,
  timestamp,
  date,
  numeric,
  real,
  jsonb,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { suppliers, customers } from "./suppliers";
import {
  invoiceStatusEnum,
  invoiceCauseEnum,
  fixTypeEnum,
  fixStatusEnum,
  evidenceSourceEnum,
} from "./enums";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    aribaPoId: text("ariba_po_id"),
    amount: numeric("amount", { precision: 14, scale: 2 }),
    currency: text("currency").notNull().default("USD"),
    status: text("status"), // as shown in Ariba, e.g. "Ordered", "Received"
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("purchase_orders_supplier_po_uq").on(t.supplierId, t.poNumber)],
);

// An overdue invoice pulled from QuickBooks.
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id").references(() => purchaseOrders.id, {
      onDelete: "set null",
    }),
    quickbooksInvoiceId: text("quickbooks_invoice_id").notNull(),
    invoiceNumber: text("invoice_number").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    dueDate: date("due_date").notNull(), // days overdue is worked out from this
    status: invoiceStatusEnum("status").notNull().default("OVERDUE"),
    aribaInvoiceId: text("ariba_invoice_id"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    // Set when the invoice is still unpaid in QuickBooks but falls outside the supplier's
    // import range: it is hidden everywhere (not deleted, so its history comes back with it).
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("invoices_supplier_qbo_uq").on(t.supplierId, t.quickbooksInvoiceId),
    index("invoices_status_idx").on(t.status),
  ],
);

// Something the tool found while investigating: a portal screen, an email, etc.
export const evidence = pgTable(
  "evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    source: evidenceSourceEnum("source").notNull(),
    externalId: text("external_id"),     // e.g. Gmail message ID, so the same email is saved once
    summary: text("summary").notNull(),  // e.g. "Ariba status: Rejected"
    excerpt: text("excerpt"),            // exact text copied from the page or email
    snapshotPath: text("snapshot_path"), // screenshot of the portal page, if any
    occurredAt: timestamp("occurred_at", { withTimezone: true }), // when the email was sent / status changed
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("evidence_invoice_idx").on(t.invoiceId),
    unique("evidence_invoice_source_external_uq").on(t.invoiceId, t.source, t.externalId),
  ],
);

// Why an invoice is stuck, how sure we are, and which text proves it.
export const diagnoses = pgTable(
  "diagnoses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    cause: invoiceCauseEnum("cause").notNull(),
    confidence: real("confidence").notNull(), // 0 to 1
    citedText: jsonb("cited_text").$type<string[]>().notNull().default([]),
    evidenceIds: jsonb("evidence_ids").$type<string[]>().notNull().default([]),
    method: text("method").$type<"rules" | "ai" | "person">().notNull().default("rules"), // who decided: fixed rules, the AI, or the supplier
    reason: text("reason"), // AI's one-line explanation for the supplier
    createdAt: createdAt(),
  },
  (t) => [index("diagnoses_invoice_idx").on(t.invoiceId)],
);

// A prepared fix and what happened to it.
export const fixes = pgTable(
  "fixes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    diagnosisId: uuid("diagnosis_id").references(() => diagnoses.id, { onDelete: "set null" }),
    type: fixTypeEnum("type").notNull(),
    status: fixStatusEnum("status").notNull().default("PENDING_APPROVAL"),
    summary: text("summary").notNull(), // plain-English text the supplier approves
    payload: jsonb("payload").$type<Record<string, unknown>>(), // data needed to carry it out
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("fixes_invoice_idx").on(t.invoiceId), index("fixes_status_idx").on(t.status)],
);
