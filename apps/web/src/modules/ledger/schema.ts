import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { organization, user } from "../auth/schema.ts";
import { bankTransaction, bankTransactionTypeEnum } from "../sync/schema.ts";

export const subcategoryKindEnum = pgEnum("subcategory_kind", [
  "income",
  "fixed",
  "variable",
  "transfer",
]);

// Household-scoped (ADR-0001): a household's own subcategory inside a
// product category (packages/core/src/ledger/categories/taxonomy.ts), for
// spending the built-in taxonomy doesn't cover. Its id is opaque, told apart
// from a product subcategory id ("housing.rent") only by SubcategoryRef.type.
// (household_id, id) is unique so composite foreign keys below can target a
// specific household's own subcategory and no other's.
export const householdSubcategory = pgTable(
  "household_subcategory",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    categoryId: text("category_id").notNull(),
    name: text("name").notNull(),
    kind: subcategoryKindEnum("kind").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("household_subcategory_household_id_id_unique").on(table.householdId, table.id),
    uniqueIndex("household_subcategory_household_category_name_uidx").on(
      table.householdId,
      table.categoryId,
      sql`lower(${table.name})`,
    ),
  ],
);

// Household-scoped (ADR-0001): a household's override of a product
// subcategory's default kind, e.g. treating "leisure.travel" as fixed.
// Absence means the product default (taxonomy.ts) applies.
export const subcategoryKindOverride = pgTable(
  "subcategory_kind_override",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    productSubcategoryId: text("product_subcategory_id").notNull(),
    kind: subcategoryKindEnum("kind").notNull(),
  },
  (table) => [
    primaryKey({
      name: "subcategory_kind_override_pk",
      columns: [table.householdId, table.productSubcategoryId],
    }),
  ],
);

// Household-scoped (ADR-0001): a member's standing rule, applied at read
// time by packages/core/src/ledger/categories/categorize.ts and never
// written onto a transaction (design contract's key decision: only manual
// choices are persisted). direction null matches either; amount_centavos null
// matches any amount, else only that absolute amount in amount_currency
// (ADR-0002: an amount always carries its currency). Targets exactly one
// subcategory, product or the household's own; the composite foreign key
// only lets it point at this household's own household_subcategory, and the
// check makes "exactly one target" a database invariant, not just app code.
export const categorizationRule = pgTable(
  "categorization_rule",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    pattern: text("pattern").notNull(),
    direction: bankTransactionTypeEnum("direction"),
    amountCentavos: bigint("amount_centavos", { mode: "number" }),
    amountCurrency: text("amount_currency"),
    productSubcategoryId: text("product_subcategory_id"),
    householdSubcategoryId: text("household_subcategory_id"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "categorization_rule_household_subcategory_fk",
      columns: [table.householdId, table.householdSubcategoryId],
      foreignColumns: [householdSubcategory.householdId, householdSubcategory.id],
    }).onDelete("cascade"),
    check(
      "categorization_rule_target_check",
      sql`num_nonnulls(${table.productSubcategoryId}, ${table.householdSubcategoryId}) = 1`,
    ),
    check("categorization_rule_amount_check", sql`${table.amountCentavos} > 0`),
    check(
      "categorization_rule_amount_currency_check",
      sql`num_nonnulls(${table.amountCentavos}, ${table.amountCurrency}) in (0, 2)`,
    ),
    unique("categorization_rule_household_pattern_direction_amount_unique")
      .on(
        table.householdId,
        table.pattern,
        table.direction,
        table.amountCentavos,
        table.amountCurrency,
      )
      .nullsNotDistinct(),
  ],
);

// Scoped through the transaction's account, like bank_transaction itself
// (ADR-0001): a manual choice is a fact about the transaction, not about the
// household that made it, so it travels with the account when the account
// moves. A choice pointing at a household's own subcategory only resolves
// while the transaction is visible to that household (the read path passes
// every joined row through categorization-repository.ts's
// manualSubcategoryRefFrom, which compares subcategory_household_id with the
// reading scope); once the
// account moves elsewhere, the destination household's rules and defaults
// take over instead (ADR-0001, "Moving an account between households").
// This table and the marks, deferrals, links and dismissals below are also
// written by bank_account_carry_choices (SQL, ADR-0011): a new or renamed
// column is changed there too.
export const transactionCategorization = pgTable(
  "transaction_categorization",
  {
    transactionId: text("transaction_id")
      .primaryKey()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    productSubcategoryId: text("product_subcategory_id"),
    householdSubcategoryId: text("household_subcategory_id"),
    // Not a scope column: it only names the household that owns
    // household_subcategory_id, so the composite foreign key below can
    // target that household's own subcategory and no other's.
    subcategoryHouseholdId: text("subcategory_household_id"),
    categorizedByUserId: text("categorized_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    categorizedAt: timestamp("categorized_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "transaction_categorization_household_subcategory_fk",
      columns: [table.subcategoryHouseholdId, table.householdSubcategoryId],
      foreignColumns: [householdSubcategory.householdId, householdSubcategory.id],
    }).onDelete("cascade"),
    check(
      "transaction_categorization_target_check",
      sql`(${table.productSubcategoryId} is not null and ${table.householdSubcategoryId} is null and ${table.subcategoryHouseholdId} is null)
        or (${table.productSubcategoryId} is null and ${table.householdSubcategoryId} is not null and ${table.subcategoryHouseholdId} is not null)`,
    ),
  ],
);

// Scoped through the transaction's account, like transaction_categorization
// above (ADR-0001 line 61): a member's mark is a fact about the transaction,
// not about the household that made it, so it travels with the account when
// it moves. Read time (packages/core/src/ledger/transfers/resolve-ledger.ts)
// gives a mark the highest precedence, ahead of a detected pair: true always
// makes the transaction an internal transfer, false never does, whatever
// pairing or categorization would otherwise say.
export const internalTransferMark = pgTable("internal_transfer_mark", {
  transactionId: text("transaction_id")
    .primaryKey()
    .references(() => bankTransaction.id, { onDelete: "cascade" }),
  isInternalTransfer: boolean("is_internal_transfer").notNull(),
  markedByUserId: text("marked_by_user_id").references(() => user.id, { onDelete: "set null" }),
  markedAt: timestamp("marked_at", { withTimezone: true }).defaultNow().notNull(),
});

// Household-scoped (ADR-0001), unlike the two annotations above: putting a
// transaction off is this household's way through Categorizar, not a fact
// about the transaction, so it stays behind when the account moves. Read only
// while the transaction's account is still this household's. No author is
// kept (LGPD data minimization): nothing reads who did it.
export const categorizationDeferral = pgTable(
  "categorization_deferral",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    deferredAt: timestamp("deferred_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      name: "categorization_deferral_pk",
      columns: [table.householdId, table.transactionId],
    }),
    index("categorization_deferral_transaction_id_idx").on(table.transactionId),
  ],
);

export const transactionLinkKindEnum = pgEnum("transaction_link_kind", ["offset", "funding"]);

// Scoped through the two transactions' accounts, like internal_transfer_mark
// above (ADR-0001): a confirmed link is a fact about the transactions, not
// about the household that confirmed it, so it travels with the account when
// either side moves, and every read and write proves both transactions are
// currently in the session's household. A transaction is in at most one
// link, enforced by the two unique constraints below rather than by a
// single-column id, since either side can be the debit or the credit leg of
// its own link but never of two.
export const transactionLink = pgTable(
  "transaction_link",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    debitTransactionId: text("debit_transaction_id")
      .notNull()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    creditTransactionId: text("credit_transaction_id")
      .notNull()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    kind: transactionLinkKindEnum("kind").notNull(),
    linkedByUserId: text("linked_by_user_id").references(() => user.id, { onDelete: "set null" }),
    linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("transaction_link_debit_transaction_id_unique").on(table.debitTransactionId),
    unique("transaction_link_credit_transaction_id_unique").on(table.creditTransactionId),
  ],
);

// Household-scoped (ADR-0001), like categorization_deferral above: "this
// pair is not a link" is this household's own call, not a fact about either
// transaction, so it stays behind when an account moves and a link suggested
// again for the same pair in a different household starts without it. No
// author is kept (LGPD data minimization), matching categorization_deferral.
export const transactionLinkDismissal = pgTable(
  "transaction_link_dismissal",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    debitTransactionId: text("debit_transaction_id")
      .notNull()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    creditTransactionId: text("credit_transaction_id")
      .notNull()
      .references(() => bankTransaction.id, { onDelete: "cascade" }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      name: "transaction_link_dismissal_pk",
      columns: [table.householdId, table.debitTransactionId, table.creditTransactionId],
    }),
  ],
);

// Household-scoped (ADR-0001): the household's "this is not a fixed cost", so
// the recurring-spend suggestion for that subcategory never comes back. The
// target is modelled on categorization_rule's. No author is kept (LGPD data
// minimization), matching transaction_link_dismissal.
export const fixedSuggestionDismissal = pgTable(
  "fixed_suggestion_dismissal",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    productSubcategoryId: text("product_subcategory_id"),
    householdSubcategoryId: text("household_subcategory_id"),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "fixed_suggestion_dismissal_household_subcategory_fk",
      columns: [table.householdId, table.householdSubcategoryId],
      foreignColumns: [householdSubcategory.householdId, householdSubcategory.id],
    }).onDelete("cascade"),
    check(
      "fixed_suggestion_dismissal_target_check",
      sql`num_nonnulls(${table.productSubcategoryId}, ${table.householdSubcategoryId}) = 1`,
    ),
    unique("fixed_suggestion_dismissal_household_target_unique")
      .on(table.householdId, table.productSubcategoryId, table.householdSubcategoryId)
      .nullsNotDistinct(),
  ],
);
