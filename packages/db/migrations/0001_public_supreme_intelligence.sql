ALTER TABLE "evidence" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "evidence" ADD COLUMN "occurred_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_invoice_source_external_uq" UNIQUE("invoice_id","source","external_id");