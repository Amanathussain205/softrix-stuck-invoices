import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, unique, customType, jsonb } from "drizzle-orm/pg-core";
import type { ImportRangeSetting } from "@softrix/shared";
import { connectionProviderEnum, connectionStatusEnum, documentTypeEnum, planEnum } from "./enums";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

// A company using the tool (Softrix's customer).
export const suppliers = pgTable("suppliers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // scrypt hash for login; null until a password is set
  plan: planEnum("plan").notNull().default("GROWTH"),
  // End of the free trial (14 days from sign-up); null = paying, no trial.
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).default(sql`now() + interval '14 days'`),
  // Which QuickBooks invoices to bring in (time range picked on the Connections page).
  // Null = not chosen yet: the server default (QBO_IMPORT_FROM) applies.
  qboImportRange: jsonb("qbo_import_range").$type<ImportRangeSetting>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// A supplier's QuickBooks / Google / Ariba login. Secrets are stored encrypted
// (AES-256-GCM, see packages/security) — never in plain text.
export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    provider: connectionProviderEnum("provider").notNull(),
    status: connectionStatusEnum("status").notNull().default("ACTIVE"),
    accountLabel: text("account_label"), // e.g. Gmail address, QBO company name, Ariba username
    encryptedCredentials: text("encrypted_credentials").notNull(),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("connections_supplier_provider_uq").on(t.supplierId, t.provider)],
);

// A buyer the supplier invoices (from QuickBooks customers).
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    quickbooksCustomerId: text("quickbooks_customer_id").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    aribaNetworkId: text("ariba_network_id"), // buyer's ANID, if they use Ariba
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("customers_supplier_qbo_uq").on(t.supplierId, t.quickbooksCustomerId)],
);

// Raw file bytes (Postgres bytea).
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

// Files the buyer may ask for (W-9, insurance certificate, ...).
export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  supplierId: uuid("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  type: documentTypeEnum("type").notNull(),
  fileName: text("file_name").notNull(),
  storagePath: text("storage_path").notNull(),
  // The file itself. Kept in the database so it survives on Vercel, whose disk is wiped.
  // Null for files uploaded before this column existed: those are still read from disk.
  content: bytea("content"),
  expiresAt: timestamp("expires_at", { withTimezone: true }), // e.g. insurance cert expiry
  createdAt: createdAt(),
});
