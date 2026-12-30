-- What the household chose about an account stays with whichever copy of it
-- counts (ADR-0005, third amendment of 2026-12-30). Functions, not a service,
-- because the counted copy can go by a cascade no service runs in.
--
-- The live rows two copies of one account have in common, one to one: the same
-- day, direction, amount and description, then the same day, direction and
-- amount when both copies have as many of them left. A table never analyzed is
-- estimated at a few rows, and the nested loops planned for them take a minute
-- at 20,000 a copy, under the household's lock.
CREATE FUNCTION "bank_account_same_transactions"(from_account text, to_account text)
RETURNS TABLE("from_id" text, "to_id" text) AS $$
  WITH live AS (
    SELECT "id", "account_id", "occurred_at", lower(btrim("description")) AS said,
      concat_ws('|', "date", "type", "amount_centavos", "currency") AS money
    FROM "bank_transaction"
    WHERE "account_id" IN (from_account, to_account) AND "removed_at" IS NULL
  ),
  described AS (
    SELECT *, row_number() OVER (
      PARTITION BY "account_id", money, said ORDER BY "occurred_at" NULLS LAST, "id"
    ) AS place
    FROM live
  ),
  same AS (
    SELECT a."id" AS from_id, b."id" AS to_id
    FROM described a
    JOIN described b ON b.money = a.money AND b.said = a.said AND b.place = a.place
    WHERE a."account_id" = from_account AND b."account_id" = to_account
  ),
  rest AS (
    SELECT *,
      row_number() OVER (
        PARTITION BY "account_id", money ORDER BY "occurred_at" NULLS LAST, said, "id"
      ) AS place,
      count(*) OVER (PARTITION BY "account_id", money) AS total
    FROM live
    WHERE "id" NOT IN (SELECT same.from_id FROM same UNION ALL SELECT same.to_id FROM same)
  )
  SELECT same.from_id, same.to_id FROM same
  UNION ALL
  SELECT a."id", b."id"
  FROM rest a
  JOIN rest b ON b.money = a.money AND b.place = a.place AND b.total = a.total
  WHERE a."account_id" = from_account AND b."account_id" = to_account;
$$ LANGUAGE sql STABLE SET enable_nestloop = off;
--> statement-breakpoint
-- Copies the choices to the copy that counts from now on, and leaves the
-- originals, which are what the other one has if it turns out to be another
-- account. `from_wins` when only the first one was counting in the household:
-- what the other one holds is then older. Otherwise its own choices stay and
-- only gaps are filled, except that a reserve or joint mark on either is kept.
-- An author being deleted by the same statement is left out.
CREATE FUNCTION "bank_account_carry_choices"(
  from_account text, to_account text, in_household text, from_wins boolean
) RETURNS void AS $$
DECLARE
  from_ids text[];
  to_ids text[];
BEGIN
  SELECT array_agg(pair."from_id"), array_agg(pair."to_id") INTO from_ids, to_ids
  FROM "bank_account_same_transactions"(from_account, to_account) AS pair;

  UPDATE "bank_account" AS kept
  SET "label" = other."label", "shared_since" = other."shared_since"
  FROM "bank_account" AS other
  WHERE kept."id" = to_account AND other."id" = from_account
    AND (from_wins OR (kept."label" = 'individual' AND other."label" = 'shared'))
    AND (kept."label", kept."shared_since") IS DISTINCT FROM (other."label", other."shared_since");

  INSERT INTO "reserve_mark" AS kept ("household_id", "account_id", "is_reserve", "liquidity",
    "institution_id", "updated_by_user_id", "updated_at")
  SELECT mark."household_id", to_account, mark."is_reserve", mark."liquidity",
    mark."institution_id", author."id",
    CASE WHEN mark."is_reserve" THEN mark."updated_at" + interval '1 microsecond' ELSE now() END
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
    -- A date a microsecond after the other's says the account entered the
    -- reserve because of it, and no other change may be dated so:
    -- bank_account_take_back_reserve_mark.
    "updated_at" = CASE WHEN excluded."is_reserve" AND NOT kept."is_reserve"
      THEN excluded."updated_at" WHEN from_wins THEN now() ELSE kept."updated_at" END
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
-- The two turned out to be different accounts, and one mark on both would count
-- two balances in the reserve. Whichever of the two is in the reserve because of
-- the other leaves it, keeping its liquidity and institution. A mark a member
-- set since has another date.
CREATE FUNCTION "bank_account_take_back_reserve_mark"(
  held_account text, counted_account text, in_household text
) RETURNS void AS $$
  UPDATE "reserve_mark" AS carried
  SET "is_reserve" = false, "updated_at" = now()
  FROM "reserve_mark" AS original
  WHERE carried."household_id" = in_household AND original."household_id" = in_household
    AND carried."account_id" IN (held_account, counted_account)
    AND original."account_id" IN (held_account, counted_account)
    AND carried."is_reserve"
    AND carried."updated_at" > original."updated_at"
    AND carried."updated_at" < original."updated_at" + interval '1 millisecond';
$$ LANGUAGE sql;
--> statement-breakpoint
-- 0046's function, which now also gives the copy that comes back what the
-- household chose on the one that goes, and picks it as pickCountedCopy does
-- (packages/core): open, then up to date, then the oldest.
CREATE OR REPLACE FUNCTION "bank_account_give_back_held_out"(gone_id text, still_in text, deleted_connection_id text) RETURNS void AS $$
DECLARE
  held RECORD;
  heirs jsonb := '{}';
BEGIN
  FOR held IN
    SELECT "bank_account"."id", "connection_id", "held_out_household_id" AS "household_id"
    FROM "bank_account"
    JOIN "bank_connection" ON "bank_connection"."id" = "bank_account"."connection_id"
    WHERE "same_as_account_id" = gone_id
      AND "held_out_household_id" IS NOT NULL
      AND "household_id" IS NULL
      AND "held_out_household_id" IS DISTINCT FROM still_in
      -- One of the same connection is being deleted by the same statement,
      -- which fails if its rows change underneath it.
      AND "connection_id" IS DISTINCT FROM deleted_connection_id
    ORDER BY ("closed_at" IS NOT NULL),
      CASE WHEN "closed_at" IS NULL THEN least(
        coalesce("provider_updated_at", "last_synced_at", "synced_at"), now() - interval '48 hours'
      ) END DESC,
      "bank_account"."created_at", "bank_account"."id"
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
        PERFORM "bank_account_carry_choices"(gone_id, held."id", held."household_id", true);
      END IF;
    ELSE
      UPDATE "bank_account" SET "held_out_household_id" = NULL, "same_as_account_id" = NULL
      WHERE "id" = held."id";
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;
