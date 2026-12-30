-- 0047's two functions again, with the same signatures, so the previous version
-- of the app keeps working while this one deploys, and one new function. No row
-- is touched here.
CREATE OR REPLACE FUNCTION "bank_account_carry_choices"(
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
CREATE OR REPLACE FUNCTION "bank_account_give_back_held_out"(gone_id text, still_in text, deleted_connection_id text) RETURNS void AS $$
DECLARE
  held RECORD;
  named RECORD;
  heirs jsonb := '{}';
  is_deleted boolean := deleted_connection_id IS NOT NULL;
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

  -- Where a reserve mark came from is what tells which of two copies got it
  -- from the other (bank_account_take_back_reserve_mark), so it follows the copy
  -- that takes the gone one's place. A deleted account leaves no id behind: with
  -- no copy taking its place, the counted one among those naming it becomes the
  -- origin of the others.
  FOR named IN
    SELECT mark."household_id",
      coalesce(
        heirs ->> mark."household_id",
        CASE WHEN is_deleted THEN (array_agg(
          mark."account_id"
          ORDER BY (account."household_id" IS NOT DISTINCT FROM mark."household_id") DESC,
            mark."account_id"
        ))[1] END
      ) AS "heir"
    FROM "reserve_mark" AS mark
    JOIN "bank_account" AS account ON account."id" = mark."account_id"
    WHERE mark."carried_from_account_id" = gone_id AND mark."account_id" <> gone_id
    GROUP BY mark."household_id"
  LOOP
    CONTINUE WHEN named."heir" IS NULL;

    -- One that only left can come back, and then only one of the two marks stays.
    IF NOT is_deleted THEN
      UPDATE "reserve_mark" SET "carried_from_account_id" = named."heir"
      WHERE "household_id" = named."household_id" AND "account_id" = gone_id
        AND "carried_from_account_id" IS NULL
        AND EXISTS (
          SELECT 1 FROM "reserve_mark" AS heir
          WHERE heir."household_id" = named."household_id" AND heir."account_id" = named."heir"
            AND heir."carried_from_account_id" = gone_id
        );
    END IF;

    -- A mark of an account deleted earlier in the same cascade is still here, and
    -- updating it would check its foreign key again and abort the deletion.
    UPDATE "reserve_mark" SET "carried_from_account_id" = nullif(named."heir", "account_id")
    WHERE "household_id" = named."household_id" AND "carried_from_account_id" = gone_id
      AND "account_id" <> gone_id
      AND EXISTS (
        SELECT 1 FROM "bank_account" WHERE "bank_account"."id" = "reserve_mark"."account_id"
      );
  END LOOP;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- A reserve mark is the household's own: the one it has on the copy that was
-- counting is newer than what it had said about an account that now comes back,
-- so that one goes before the choices are carried.
CREATE FUNCTION "bank_account_drop_outdated_reserve_mark"(
  returning_account text, counted_account text, in_household text
) RETURNS void AS $$
  DELETE FROM "reserve_mark" AS outdated
  USING "reserve_mark" AS counted
  WHERE outdated."household_id" = in_household AND outdated."account_id" = returning_account
    AND counted."household_id" = in_household AND counted."account_id" = counted_account;
$$ LANGUAGE sql;
