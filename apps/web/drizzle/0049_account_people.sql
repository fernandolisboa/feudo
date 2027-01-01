CREATE TYPE "public"."bank_account_shared_kind" AS ENUM('joint', 'shared');--> statement-breakpoint
CREATE TABLE "bank_account_person" (
	"account_id" text NOT NULL,
	"household_id" text NOT NULL,
	"member_id" text NOT NULL,
	CONSTRAINT "bank_account_person_pk" PRIMARY KEY("account_id","household_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "bank_account" ADD COLUMN "shared_kind" "bank_account_shared_kind";--> statement-breakpoint
ALTER TABLE "bank_account_person" ADD CONSTRAINT "bank_account_person_account_id_bank_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account_person" ADD CONSTRAINT "bank_account_person_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account_person" ADD CONSTRAINT "bank_account_person_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_account_person_householdId_idx" ON "bank_account_person" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "bank_account_person_memberId_idx" ON "bank_account_person" USING btree ("member_id");
--> statement-breakpoint
-- 0048's function with the same signature, which now also carries the kind of a
-- shared account and its people: the destination gets the source's people and
-- the source's owner, minus its own owner.
CREATE OR REPLACE FUNCTION "bank_account_carry_choices"(
  from_account text, to_account text, in_household text, from_wins boolean
) RETURNS void AS $$
DECLARE
  from_ids text[];
  to_ids text[];
  people text[];
BEGIN
  SELECT array_agg(pair."from_id"), array_agg(pair."to_id") INTO from_ids, to_ids
  FROM "bank_account_same_transactions"(from_account, to_account) AS pair;

  UPDATE "bank_account" AS kept
  SET "label" = other."label", "shared_since" = other."shared_since",
    "shared_kind" = other."shared_kind"
  FROM "bank_account" AS other
  WHERE kept."id" = to_account AND other."id" = from_account
    AND (from_wins OR (kept."label" = 'individual' AND other."label" = 'shared'))
    AND (kept."label", kept."shared_since", kept."shared_kind")
      IS DISTINCT FROM (other."label", other."shared_since", other."shared_kind");

  -- The source's people and its owner. Their member rows are locked before any
  -- person row is touched: a departure holds its member row and then deletes
  -- that member's person rows.
  SELECT array_agg(locked."id") INTO people
  FROM (
    SELECT "member"."id" FROM "member"
    WHERE "member"."organization_id" = in_household
      AND (
        "member"."id" IN (
          SELECT person."member_id" FROM "bank_account_person" AS person
          JOIN "bank_account" AS source ON source."id" = person."account_id"
          WHERE person."account_id" = from_account AND person."household_id" = in_household
            AND source."label" = 'shared'
        )
        OR "member"."user_id" = (
          SELECT connection."user_id" FROM "bank_account" AS source
          JOIN "bank_connection" AS connection ON connection."id" = source."connection_id"
          WHERE source."id" = from_account
        )
      )
    ORDER BY "member"."id"
    FOR KEY SHARE
  ) AS locked;

  IF (SELECT "label" FROM "bank_account" WHERE "id" = to_account) = 'individual' THEN
    DELETE FROM "bank_account_person"
    WHERE "account_id" = to_account AND "household_id" = in_household;
  ELSE
    IF from_wins THEN
      DELETE FROM "bank_account_person"
      WHERE "account_id" = to_account AND "household_id" = in_household
        AND "member_id" <> ALL (coalesce(people, '{}'));
    END IF;
    INSERT INTO "bank_account_person" ("account_id", "household_id", "member_id")
    SELECT to_account, in_household, "member"."id" FROM "member"
    WHERE "member"."id" = ANY (people)
      AND "member"."user_id" IS DISTINCT FROM (
        SELECT connection."user_id" FROM "bank_account" AS destination
        JOIN "bank_connection" AS connection ON connection."id" = destination."connection_id"
        WHERE destination."id" = to_account
      )
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO "reserve_mark" AS kept ("household_id", "account_id", "is_reserve", "liquidity",
    "institution_id", "carried_from_account_id", "updated_by_user_id", "updated_at")
  SELECT mark."household_id", to_account, mark."is_reserve", mark."liquidity",
    mark."institution_id",
    nullif(coalesce(mark."carried_from_account_id", from_account), to_account),
    author."id", mark."updated_at"
  FROM "reserve_mark" AS mark
  LEFT JOIN "user" AS author ON author."id" = mark."updated_by_user_id"
  WHERE mark."household_id" = in_household AND mark."account_id" = from_account
  ON CONFLICT ("household_id", "account_id") DO UPDATE
  SET "is_reserve" = excluded."is_reserve" OR (kept."is_reserve" AND NOT from_wins),
    "liquidity" = CASE WHEN from_wins THEN excluded."liquidity"
      ELSE coalesce(kept."liquidity", excluded."liquidity") END,
    "institution_id" = CASE WHEN from_wins THEN excluded."institution_id"
      ELSE coalesce(kept."institution_id", excluded."institution_id") END,
    "updated_by_user_id" = CASE WHEN from_wins OR (excluded."is_reserve" AND NOT kept."is_reserve")
      THEN excluded."updated_by_user_id" ELSE kept."updated_by_user_id" END,
    "carried_from_account_id" = CASE WHEN excluded."is_reserve" AND NOT kept."is_reserve"
      THEN excluded."carried_from_account_id" ELSE kept."carried_from_account_id" END,
    "updated_at" = CASE WHEN from_wins OR (excluded."is_reserve" AND NOT kept."is_reserve")
      THEN excluded."updated_at" ELSE kept."updated_at" END
  WHERE NOT from_wins OR (kept."is_reserve", kept."liquidity", kept."institution_id")
    IS DISTINCT FROM (excluded."is_reserve", excluded."liquidity", excluded."institution_id");

  INSERT INTO "transaction_categorization" AS kept ("transaction_id", "product_subcategory_id",
    "household_subcategory_id", "subcategory_household_id", "categorized_by_user_id", "categorized_at")
  SELECT pair.to_id, chosen."product_subcategory_id", chosen."household_subcategory_id",
    chosen."subcategory_household_id", author."id", chosen."categorized_at"
  FROM unnest(from_ids, to_ids) AS pair(from_id, to_id)
  JOIN "transaction_categorization" AS chosen ON chosen."transaction_id" = pair.from_id
  LEFT JOIN "user" AS author ON author."id" = chosen."categorized_by_user_id"
  WHERE chosen."subcategory_household_id" IS NULL OR chosen."subcategory_household_id" = in_household
  ON CONFLICT ("transaction_id") DO UPDATE
  SET "product_subcategory_id" = excluded."product_subcategory_id",
    "household_subcategory_id" = excluded."household_subcategory_id",
    "subcategory_household_id" = excluded."subcategory_household_id",
    "categorized_by_user_id" = excluded."categorized_by_user_id",
    "categorized_at" = excluded."categorized_at"
  WHERE from_wins;

  INSERT INTO "internal_transfer_mark" AS kept
    ("transaction_id", "is_internal_transfer", "marked_by_user_id", "marked_at")
  SELECT pair.to_id, mark."is_internal_transfer", author."id", mark."marked_at"
  FROM unnest(from_ids, to_ids) AS pair(from_id, to_id)
  JOIN "internal_transfer_mark" AS mark ON mark."transaction_id" = pair.from_id
  LEFT JOIN "user" AS author ON author."id" = mark."marked_by_user_id"
  ON CONFLICT ("transaction_id") DO UPDATE
  SET "is_internal_transfer" = excluded."is_internal_transfer",
    "marked_by_user_id" = excluded."marked_by_user_id", "marked_at" = excluded."marked_at"
  WHERE from_wins;

  INSERT INTO "categorization_deferral" ("household_id", "transaction_id", "deferred_at")
  SELECT deferral."household_id", pair.to_id, deferral."deferred_at"
  FROM unnest(from_ids, to_ids) AS pair(from_id, to_id)
  JOIN "categorization_deferral" AS deferral ON deferral."transaction_id" = pair.from_id
  WHERE deferral."household_id" = in_household
  ON CONFLICT DO NOTHING;

  -- A link of the receiving copy goes only when one about to be carried takes
  -- its place.
  IF from_wins THEN
    DELETE FROM "transaction_link" AS taken
    USING "transaction_link" AS link,
      unnest(from_ids, to_ids) AS debit(from_id, to_id),
      unnest(from_ids, to_ids) AS credit(from_id, to_id)
    WHERE debit.from_id = link."debit_transaction_id"
      AND credit.from_id = link."credit_transaction_id"
      AND (taken."debit_transaction_id" IN (debit.to_id, credit.to_id)
        OR taken."credit_transaction_id" IN (debit.to_id, credit.to_id))
      AND (taken."debit_transaction_id", taken."credit_transaction_id", taken."kind")
        IS DISTINCT FROM (debit.to_id, credit.to_id, link."kind");
  END IF;

  -- A link joins two transactions of one account, so both have a pair or it stays.
  INSERT INTO "transaction_link" ("id", "debit_transaction_id", "credit_transaction_id", "kind",
    "linked_by_user_id", "linked_at")
  SELECT gen_random_uuid()::text, debit.to_id, credit.to_id, link."kind", author."id", link."linked_at"
  FROM "transaction_link" AS link
  JOIN unnest(from_ids, to_ids) AS debit(from_id, to_id)
    ON debit.from_id = link."debit_transaction_id"
  JOIN unnest(from_ids, to_ids) AS credit(from_id, to_id)
    ON credit.from_id = link."credit_transaction_id"
  LEFT JOIN "user" AS author ON author."id" = link."linked_by_user_id"
  WHERE NOT EXISTS (
    SELECT 1 FROM "transaction_link" AS taken
    WHERE taken."debit_transaction_id" IN (debit.to_id, credit.to_id)
      OR taken."credit_transaction_id" IN (debit.to_id, credit.to_id)
  ) AND (from_wins OR NOT EXISTS (
    SELECT 1 FROM "transaction_link_dismissal" AS dismissal
    WHERE dismissal."household_id" = in_household
      AND dismissal."debit_transaction_id" = debit.to_id
      AND dismissal."credit_transaction_id" = credit.to_id
  ))
  ON CONFLICT DO NOTHING;

  INSERT INTO "transaction_link_dismissal"
    ("household_id", "debit_transaction_id", "credit_transaction_id", "dismissed_at")
  SELECT dismissal."household_id", debit.to_id, credit.to_id, dismissal."dismissed_at"
  FROM "transaction_link_dismissal" AS dismissal
  JOIN unnest(from_ids, to_ids) AS debit(from_id, to_id)
    ON debit.from_id = dismissal."debit_transaction_id"
  JOIN unnest(from_ids, to_ids) AS credit(from_id, to_id)
    ON credit.from_id = dismissal."credit_transaction_id"
  WHERE dismissal."household_id" = in_household
  ON CONFLICT DO NOTHING;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- A deleted connection is gone by the time its accounts' delete triggers run, so
-- nothing would say whose the counted copy was. Its owner is put among the
-- people of the accounts that have a copy to hand over to; those rows go with
-- the accounts, in the same statement.
CREATE FUNCTION "bank_connection_keep_owner_for_copies"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "bank_account_person" ("account_id", "household_id", "member_id")
  SELECT counted."id", counted."household_id", "member"."id"
  FROM "bank_account" AS counted
  JOIN "member" ON "member"."organization_id" = counted."household_id"
    AND "member"."user_id" = OLD."user_id"
  WHERE counted."connection_id" = OLD."id"
    AND EXISTS (
      SELECT 1 FROM "bank_account" AS held
      WHERE held."same_as_account_id" = counted."id"
        AND held."held_out_household_id" = counted."household_id"
        AND held."connection_id" <> OLD."id"
    )
  ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "bank_connection_deleted_trigger"
BEFORE DELETE ON "bank_connection"
FOR EACH ROW EXECUTE FUNCTION "bank_connection_keep_owner_for_copies"();
