CREATE TABLE "separate_account_pair" (
	"household_id" text NOT NULL,
	"first_account_id" text NOT NULL,
	"second_account_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "separate_account_pair_pk" PRIMARY KEY("household_id","first_account_id","second_account_id")
);
--> statement-breakpoint
ALTER TABLE "bank_account" ADD COLUMN "held_out_household_id" text;--> statement-breakpoint
ALTER TABLE "bank_account" ADD COLUMN "same_as_account_id" text;--> statement-breakpoint
ALTER TABLE "bank_account" ADD COLUMN "holder_is_company" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "separate_account_pair" ADD CONSTRAINT "separate_account_pair_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "separate_account_pair" ADD CONSTRAINT "separate_account_pair_first_account_id_bank_account_id_fk" FOREIGN KEY ("first_account_id") REFERENCES "public"."bank_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "separate_account_pair" ADD CONSTRAINT "separate_account_pair_second_account_id_bank_account_id_fk" FOREIGN KEY ("second_account_id") REFERENCES "public"."bank_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "separate_account_pair_firstAccountId_idx" ON "separate_account_pair" USING btree ("first_account_id");--> statement-breakpoint
CREATE INDEX "separate_account_pair_secondAccountId_idx" ON "separate_account_pair" USING btree ("second_account_id");--> statement-breakpoint
ALTER TABLE "bank_account" ADD CONSTRAINT "bank_account_held_out_household_id_organization_id_fk" FOREIGN KEY ("held_out_household_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account" ADD CONSTRAINT "bank_account_same_as_account_id_bank_account_id_fk" FOREIGN KEY ("same_as_account_id") REFERENCES "public"."bank_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_account_sameAsAccountId_idx" ON "bank_account" USING btree ("same_as_account_id");--> statement-breakpoint
-- An account held out because the household already counts it through another
-- connection (ADR-0005) comes back in the same transaction in which the counted
-- copy is deleted or leaves the household, however that happens: a deleted
-- connection or user, a departure, a move. Of several copies one comes back, an
-- open one first, and the others stay out as its copies. One whose owner no
-- longer belongs to the household only stops being held.
CREATE FUNCTION "bank_account_give_back_held_out"(gone_id text, still_in text, deleted_connection_id text) RETURNS void AS $$
DECLARE
  held RECORD;
  heirs jsonb := '{}';
BEGIN
  FOR held IN
    SELECT "id", "connection_id", "held_out_household_id" AS "household_id"
    FROM "bank_account"
    WHERE "same_as_account_id" = gone_id
      AND "held_out_household_id" IS NOT NULL
      AND "household_id" IS NULL
      AND "held_out_household_id" IS DISTINCT FROM still_in
      -- One of the same connection is being deleted by the same statement,
      -- which fails if its rows change underneath it.
      AND "connection_id" IS DISTINCT FROM deleted_connection_id
    ORDER BY ("closed_at" IS NOT NULL), "created_at", "id"
  LOOP
    IF heirs ->> held."household_id" IS NOT NULL THEN
      UPDATE "bank_account" SET "same_as_account_id" = heirs ->> held."household_id"
      WHERE "id" = held."id";
      CONTINUE;
    END IF;

    -- Before the account row, the order a sync and a departure lock them in.
    PERFORM 1 FROM "member"
    JOIN "bank_connection" ON "bank_connection"."user_id" = "member"."user_id"
    JOIN "organization" ON "organization"."id" = "member"."organization_id"
    WHERE "bank_connection"."id" = held."connection_id"
      AND "member"."organization_id" = held."household_id"
    FOR KEY SHARE OF "member";

    IF FOUND THEN
      UPDATE "bank_account"
      SET "household_id" = "held_out_household_id",
        "held_out_household_id" = NULL,
        "same_as_account_id" = NULL
      WHERE "id" = held."id" AND "held_out_household_id" = held."household_id" AND "household_id" IS NULL;
      -- Nothing came back if its owner moved it while this waited for the row.
      IF FOUND THEN
        heirs := heirs || jsonb_build_object(held."household_id", held."id");
      END IF;
    ELSE
      UPDATE "bank_account" SET "held_out_household_id" = NULL, "same_as_account_id" = NULL
      WHERE "id" = held."id";
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE FUNCTION "bank_account_release_held_out"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM "bank_account_give_back_held_out"(OLD."id", NULL, OLD."connection_id");
    RETURN OLD;
  END IF;

  -- Held out itself, its copies are copies of the one it repeats.
  IF NEW."held_out_household_id" IS NOT NULL AND NEW."same_as_account_id" IS NOT NULL THEN
    UPDATE "bank_account" SET "same_as_account_id" = NEW."same_as_account_id"
    WHERE "same_as_account_id" = NEW."id" AND "id" <> NEW."same_as_account_id"
      AND "held_out_household_id" = NEW."held_out_household_id";
  END IF;

  PERFORM "bank_account_give_back_held_out"(NEW."id", NEW."household_id", NULL);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- Before, not after: the foreign key clears same_as_account_id once the row is gone.
CREATE TRIGGER "bank_account_deleted_trigger"
BEFORE DELETE ON "bank_account"
FOR EACH ROW EXECUTE FUNCTION "bank_account_release_held_out"();
--> statement-breakpoint
CREATE TRIGGER "bank_account_left_household_trigger"
AFTER UPDATE OF "household_id" ON "bank_account"
FOR EACH ROW WHEN (OLD."household_id" IS NOT NULL AND OLD."household_id" IS DISTINCT FROM NEW."household_id")
EXECUTE FUNCTION "bank_account_release_held_out"();
--> statement-breakpoint
-- 0012's function, which now also stops holding a departed member's accounts
-- out of the household.
CREATE OR REPLACE FUNCTION "member_release_departed_accounts"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.organization_id = NEW.organization_id
    AND OLD.user_id = NEW.user_id THEN
    RETURN NULL;
  END IF;

  -- Rows locked in the same order the sync's upsert writes them, so a leave
  -- racing a sync of another household's connection waits instead of
  -- deadlocking.
  PERFORM 1 FROM "bank_account"
  WHERE ("household_id" = OLD.organization_id OR "held_out_household_id" = OLD.organization_id)
    AND "connection_id" IN (
      SELECT "id" FROM "bank_connection" WHERE "user_id" = OLD.user_id
    )
  ORDER BY "connection_id", "provider_account_id" COLLATE "C"
  FOR UPDATE;

  UPDATE "bank_account" SET "held_out_household_id" = NULL, "same_as_account_id" = NULL
  WHERE "held_out_household_id" = OLD.organization_id
    AND "connection_id" IN (
      SELECT "id" FROM "bank_connection" WHERE "user_id" = OLD.user_id
    );

  UPDATE "bank_account" SET "household_id" = NULL
  WHERE "household_id" = OLD.organization_id
    AND "connection_id" IN (
      SELECT "id" FROM "bank_connection" WHERE "user_id" = OLD.user_id
    );

  UPDATE "bank_connection" SET "default_household_id" = NULL
  WHERE "user_id" = OLD.user_id AND "default_household_id" = OLD.organization_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
