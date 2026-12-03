import { pgTable, uuid, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { suppliers } from "./suppliers";
import { invoices } from "./invoices";
import { auditActorEnum } from "./enums";

// Every action the tool takes inside someone's accounts is written here.
// Rows are only ever added, never edited.
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    actor: auditActorEnum("actor").notNull(),
    action: text("action").notNull(), // e.g. "ARIBA_LOGIN", "FIX_APPROVED", "INVOICE_RESUBMITTED"
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_supplier_idx").on(t.supplierId),
    index("audit_log_created_idx").on(t.createdAt),
  ],
);
