ALTER TABLE "bank_account" ADD COLUMN "spread_ppm" integer;--> statement-breakpoint
ALTER TABLE "bank_account" ADD COLUMN "reconcile_from" date;--> statement-breakpoint
ALTER TABLE "bank_connection" ADD COLUMN "wide_read_attempted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bank_connection" ADD COLUMN "item_replaced_at" timestamp with time zone;