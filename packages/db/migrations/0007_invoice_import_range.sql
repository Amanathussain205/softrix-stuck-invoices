ALTER TABLE "suppliers" ADD COLUMN "qbo_import_range" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "archived_at" timestamp with time zone;
