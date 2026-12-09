CREATE TYPE "public"."plan" AS ENUM('STARTER', 'GROWTH', 'ENTERPRISE');--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "plan" "plan" DEFAULT 'GROWTH' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "trial_ends_at" timestamp with time zone DEFAULT now() + interval '14 days';
