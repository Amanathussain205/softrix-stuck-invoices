ALTER TYPE "public"."fix_status" ADD VALUE 'SUPERSEDED';--> statement-breakpoint
ALTER TYPE "public"."fix_type" ADD VALUE 'ANSWER_DISPUTE';--> statement-breakpoint
ALTER TYPE "public"."invoice_cause" ADD VALUE 'DISPUTED' BEFORE 'UNKNOWN';