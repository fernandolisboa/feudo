import { sql, type SQL } from "drizzle-orm";

import type { DatabaseOrTransaction } from "@/platform/db/client";
import type { ReplacedTransaction } from "@feudo/core";

// bank_account_carry_choices (SQL, ADR-0011) carries the same choices between
// two copies of an account.
//
// Both ids come from the caller, so every statement re-proves that they are two
// transactions of one account, on a connection of that user (ADR-0001).
function provenPairs(userId: string, pairs: readonly ReplacedTransaction[]): SQL {
  const values = sql.join(
    pairs.map((pair) => sql`(${pair.removedId}, ${pair.replacementId})`),
    sql`, `,
  );
  return sql`with pair as (
    select given.old_id, given.new_id, bank_account.household_id
    from (values ${values}) as given(old_id, new_id)
    join bank_transaction old on old.id = given.old_id
    join bank_transaction new
      on new.id = given.new_id and new.account_id = old.account_id and new.id <> old.id
    join bank_account on bank_account.id = old.account_id
    join bank_connection
      on bank_connection.id = bank_account.connection_id and bank_connection.user_id = ${userId}
  )`;
}

// A choice already made on the replacement wins, and the old row keeps its own
// in case its id returns. A link leg moves instead, since a transaction is in at
// most one link, unless the household dismissed the pair it would end up joining.
// The dismissal of the link's own pair does not count: it was linked after it.
export async function carryTransactionAnnotations(
  db: DatabaseOrTransaction,
  owner: { userId: string },
  pairs: readonly ReplacedTransaction[],
): Promise<void> {
  if (pairs.length === 0) {
    return;
  }
  const proven = provenPairs(owner.userId, pairs);
  await db.execute(sql`${proven}
    insert into transaction_categorization (transaction_id, product_subcategory_id,
      household_subcategory_id, subcategory_household_id, categorized_by_user_id, categorized_at)
    select pair.new_id, t.product_subcategory_id, t.household_subcategory_id,
      t.subcategory_household_id, t.categorized_by_user_id, t.categorized_at
    from transaction_categorization t join pair on pair.old_id = t.transaction_id
    on conflict do nothing`);
  await db.execute(sql`${proven}
    insert into internal_transfer_mark
      (transaction_id, is_internal_transfer, marked_by_user_id, marked_at)
    select pair.new_id, m.is_internal_transfer, m.marked_by_user_id, m.marked_at
    from internal_transfer_mark m join pair on pair.old_id = m.transaction_id
    on conflict do nothing`);
  await db.execute(sql`${proven}
    insert into categorization_deferral (household_id, transaction_id, deferred_at)
    select d.household_id, pair.new_id, d.deferred_at
    from categorization_deferral d join pair on pair.old_id = d.transaction_id
    on conflict do nothing`);
  for (const leg of [sql`debit_transaction_id`, sql`credit_transaction_id`]) {
    await db.execute(sql`${proven}
      update transaction_link set ${leg} = pair.new_id
      from pair
      where transaction_link.${leg} = pair.old_id and not exists (
        select 1 from transaction_link other
        where other.debit_transaction_id = pair.new_id or other.credit_transaction_id = pair.new_id
      ) and not exists (
        select 1 from transaction_link_dismissal d
        where d.household_id = pair.household_id
          and (d.debit_transaction_id, d.credit_transaction_id) <>
            (transaction_link.debit_transaction_id, transaction_link.credit_transaction_id)
          and d.debit_transaction_id in (
            select transaction_link.debit_transaction_id
            union select leg.new_id from pair leg
            where leg.old_id = transaction_link.debit_transaction_id
          )
          and d.credit_transaction_id in (
            select transaction_link.credit_transaction_id
            union select leg.new_id from pair leg
            where leg.old_id = transaction_link.credit_transaction_id
          )
      )`);
  }
  await db.execute(sql`${proven}
    insert into transaction_link_dismissal
      (household_id, debit_transaction_id, credit_transaction_id, dismissed_at)
    select d.household_id, coalesce(debit.new_id, d.debit_transaction_id),
      coalesce(credit.new_id, d.credit_transaction_id), d.dismissed_at
    from transaction_link_dismissal d
    left join pair debit on debit.old_id = d.debit_transaction_id
    left join pair credit on credit.old_id = d.credit_transaction_id
    where debit.old_id is not null or credit.old_id is not null
    on conflict do nothing`);
}
