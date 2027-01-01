CREATE TABLE "member_analysis_start" (
	"household_id" text NOT NULL,
	"member_id" text NOT NULL,
	"analysis_start" date NOT NULL,
	CONSTRAINT "member_analysis_start_pk" PRIMARY KEY("household_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "reserve_target_record" ADD COLUMN "analysis_group_hash" text;--> statement-breakpoint
ALTER TABLE "member_analysis_start" ADD CONSTRAINT "member_analysis_start_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_analysis_start" ADD CONSTRAINT "member_analysis_start_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_analysis_start_memberId_idx" ON "member_analysis_start" USING btree ("member_id");