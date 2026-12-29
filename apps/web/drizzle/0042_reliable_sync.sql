ALTER TABLE "bank_connection" ADD COLUMN "provider_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bank_connection" ADD COLUMN "reread_since" date;--> statement-breakpoint
ALTER TABLE "bank_transaction" ADD COLUMN "removed_at" timestamp with time zone;