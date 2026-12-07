ALTER TABLE "diagnoses" ADD COLUMN "method" text DEFAULT 'rules' NOT NULL;--> statement-breakpoint
ALTER TABLE "diagnoses" ADD COLUMN "reason" text;