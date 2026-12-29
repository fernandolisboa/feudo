CREATE TABLE "fixed_suggestion_dismissal" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"product_subcategory_id" text,
	"household_subcategory_id" text,
	"dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fixed_suggestion_dismissal_household_target_unique" UNIQUE NULLS NOT DISTINCT("household_id","product_subcategory_id","household_subcategory_id"),
	CONSTRAINT "fixed_suggestion_dismissal_target_check" CHECK (num_nonnulls("fixed_suggestion_dismissal"."product_subcategory_id", "fixed_suggestion_dismissal"."household_subcategory_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "fixed_suggestion_dismissal" ADD CONSTRAINT "fixed_suggestion_dismissal_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_suggestion_dismissal" ADD CONSTRAINT "fixed_suggestion_dismissal_household_subcategory_fk" FOREIGN KEY ("household_id","household_subcategory_id") REFERENCES "public"."household_subcategory"("household_id","id") ON DELETE cascade ON UPDATE no action;