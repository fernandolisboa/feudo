import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { member, organization, user } from "../auth/schema.ts";

export const dataProviderEnum = pgEnum("data_provider", ["pluggy"]);
export const bankAccountTypeEnum = pgEnum("bank_account_type", [
  "checking",
  "savings",
  "credit_card",
  "investment",
]);
export const bankAccountLabelEnum = pgEnum("bank_account_label", ["individual", "shared"]);
export const bankAccountSharedKindEnum = pgEnum("bank_account_shared_kind", ["joint", "shared"]);
export const rateTypeEnum = pgEnum("rate_type", [
  "percentage_of_cdi",
  "fixed_annual",
  "inflation_linked",
  "other",
]);
export const bankTransactionTypeEnum = pgEnum("bank_transaction_type", ["credit", "debit"]);
export const counterpartTypeEnum = pgEnum("counterpart_type", ["cpf", "cnpj"]);

// User-scoped (ADR-0001): one row per attempt to authenticate against the
// provider, so connectProvider/addConnection can refuse a scripted loop of
// credential guesses or item ids before a single request leaves for Pluggy.
// Holds no data beyond who and when; rows past the window are pruned daily.
export const providerAuthAttempt = pgTable(
  "provider_auth_attempt",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("provider_auth_attempt_user_attempted_idx").on(table.userId, table.attemptedAt),
  ],
);

// User-scoped (ADR-0001): the secret a user hands Feudo to read their own
// bank data. One row per user and provider; the client id and secret travel
// together inside one ciphertext (platform/crypto.ts) bound to the user id,
// whose envelope carries the key id, so a key rotation can tell old rows
// apart (ADR-0008).
export const providerCredential = pgTable(
  "provider_credential",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: dataProviderEnum("provider").notNull(),
    ciphertext: text("ciphertext").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("provider_credential_user_provider_uidx").on(table.userId, table.provider),
  ],
);

// User-scoped, append-only (ADR-0008): proof that the user saw and accepted
// the consent text before any bank connection was created with it. The text
// itself is stored, not just a version, so what was shown can be reproduced.
export const bankConnectionConsent = pgTable(
  "bank_connection_consent",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scopeVersion: text("scope_version").notNull(),
    scopeText: text("scope_text").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("bank_connection_consent_userId_idx").on(table.userId)],
);

// User-scoped (ADR-0001): one row per institution the user connected at the
// provider (a Pluggy "item"). Belongs to the user who authorized it, never to
// a household; its accounts carry the household assignment instead.
// default_household_id is not a scope: it only says where an account the
// provider starts listing later lands (#76), and is cleared by the database
// the moment its owner stops being a member there (member_departure_trigger).
export const bankConnection = pgTable(
  "bank_connection",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: dataProviderEnum("provider").notNull(),
    providerItemId: text("provider_item_id").notNull(),
    institutionName: text("institution_name").notNull(),
    institutionProviderId: text("institution_provider_id").notNull(),
    consentId: text("consent_id")
      .notNull()
      .references(() => bankConnectionConsent.id, { onDelete: "restrict" }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSyncError: text("last_sync_error"),
    lastSyncAttemptedAt: timestamp("last_sync_attempted_at", { withTimezone: true }),
    // Failed attempts since the last success, daily or manual: the third in
    // a row notifies the connection's owner once (ADR-0012).
    consecutiveSyncFailures: integer("consecutive_sync_failures").notNull().default(0),
    firstSyncSince: date("first_sync_since", { mode: "string" }),
    // When the provider itself last read the bank, which is what the data is as of.
    providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }),
    // Set only by an operator (docs/runbooks/sync.md); the next sync reads from it once.
    rereadSince: date("reread_since", { mode: "string" }),
    // When the last sync tried the wider dated read that catches old removals.
    wideReadAttemptedAt: timestamp("wide_read_attempted_at", { withTimezone: true }),
    // When provider_item_id was last replaced: at the provider, everything in
    // the new item was created then, not when this row was.
    itemReplacedAt: timestamp("item_replaced_at", { withTimezone: true }),
    defaultHouseholdId: text("default_household_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bank_connection_user_provider_item_uidx").on(
      table.userId,
      table.provider,
      table.providerItemId,
    ),
    uniqueIndex("bank_connection_consentId_uidx").on(table.consentId),
  ],
);

// Household-scoped (ADR-0001): household_id is nullable only to mean
// "unassigned" (the household it was assigned to was deleted, or its
// connection's owner left or was removed from it: member_departure_trigger);
// an unassigned account is visible only to its connection's owner. "bank_account", not
// "account": Better Auth already owns an "account" table for login providers.
export const bankAccount = pgTable(
  "bank_account",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    connectionId: text("connection_id")
      .notNull()
      .references(() => bankConnection.id, { onDelete: "cascade" }),
    householdId: text("household_id").references(() => organization.id, { onDelete: "set null" }),
    // Set together, with household_id null, while this copy of an account the
    // household already counts stays out of it. bank_account_release_held_out
    // gives it back when the counted copy goes.
    heldOutHouseholdId: text("held_out_household_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    sameAsAccountId: text("same_as_account_id").references((): AnyPgColumn => bankAccount.id, {
      onDelete: "set null",
    }),
    providerAccountId: text("provider_account_id").notNull(),
    type: bankAccountTypeEnum("type").notNull(),
    productType: text("product_type"),
    name: text("name").notNull(),
    balanceCentavos: bigint("balance_centavos", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    label: bankAccountLabelEnum("label").notNull().default("individual"),
    sharedSince: date("shared_since", { mode: "string" }),
    // Null with a shared label reads as joint.
    sharedKind: bankAccountSharedKindEnum("shared_kind"),
    holderDocumentHash: text("holder_document_hash"),
    holderIsCompany: boolean("holder_is_company").notNull().default(false),
    ratePpm: integer("rate_ppm"),
    rateType: rateTypeEnum("rate_type"),
    // The fixed yearly part on top of a percentage of CDI ("100% CDI + 5%").
    spreadPpm: integer("spread_ppm"),
    dueDate: date("due_date", { mode: "string" }),
    acquisitionDate: date("acquisition_date", { mode: "string" }),
    issuerName: text("issuer_name"),
    issuerCnpj: text("issuer_cnpj"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
    // First successful sync that no longer listed the account (#102); cleared
    // when it is listed again.
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // Rows dated before this are the replaced item's: never asked about, never
    // removed, and an unknown one the provider lists is not inserted.
    reconcileFrom: date("reconcile_from", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bank_account_connection_provider_account_uidx").on(
      table.connectionId,
      table.providerAccountId,
    ),
    index("bank_account_householdId_idx").on(table.householdId),
    index("bank_account_sameAsAccountId_idx").on(table.sameAsAccountId),
  ],
);

// Household-scoped (ADR-0001): two accounts a member said are different ones,
// so the household is not asked again and neither is held out for the other.
export const separateAccountPair = pgTable(
  "separate_account_pair",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    firstAccountId: text("first_account_id")
      .notNull()
      .references(() => bankAccount.id, { onDelete: "cascade" }),
    secondAccountId: text("second_account_id")
      .notNull()
      .references(() => bankAccount.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      name: "separate_account_pair_pk",
      columns: [table.householdId, table.firstAccountId, table.secondAccountId],
    }),
    index("separate_account_pair_firstAccountId_idx").on(table.firstAccountId),
    index("separate_account_pair_secondAccountId_idx").on(table.secondAccountId),
  ],
);

// Household-scoped (ADR-0001): the members a shared account also belongs to,
// beyond its connection's owner, who is never stored. A row counts only while
// the account is in that household, and goes with the membership.
export const bankAccountPerson = pgTable(
  "bank_account_person",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => bankAccount.id, { onDelete: "cascade" }),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({
      name: "bank_account_person_pk",
      columns: [table.accountId, table.householdId, table.memberId],
    }),
    index("bank_account_person_householdId_idx").on(table.householdId),
    index("bank_account_person_memberId_idx").on(table.memberId),
  ],
);

// Household-scoped (ADR-0001): one row per manual sync a member started,
// counted against the household's daily quota (ADR-0005). local_day is the
// household's calendar day at that moment, so the quota resets at the
// household's own midnight rather than UTC's.
export const manualSyncTrigger = pgTable(
  "manual_sync_trigger",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    triggeredByUserId: text("triggered_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    localDay: date("local_day", { mode: "string" }).notNull(),
    triggeredAt: timestamp("triggered_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("manual_sync_trigger_household_day_idx").on(table.householdId, table.localDay)],
);

// Household-scoped through its account (ADR-0001): a transaction has no
// household column of its own, so reassigning an account moves its history
// with it and an unassigned account's transactions are visible to nobody.
// The counterpart document is kept only as the same keyed hash used for
// account holders, so ledger can pair internal transfers later (ADR-0008).
export const bankTransaction = pgTable(
  "bank_transaction",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text("account_id")
      .notNull()
      .references(() => bankAccount.id, { onDelete: "cascade" }),
    providerTransactionId: text("provider_transaction_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    // The provider's instant for this transaction, when it gave one (a
    // literal UTC-midnight timestamp carries no time zone information and is
    // kept as a plain date instead, with this column left null): the ledger
    // resolves the household-local calendar day from this at read time,
    // since an account's household - and so its time zone - can change after
    // sync (CONTEXT.md's Transaction).
    occurredAt: timestamp("occurred_at", { withTimezone: true }),
    amountCentavos: bigint("amount_centavos", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    description: text("description").notNull(),
    providerCategory: text("provider_category"),
    type: bankTransactionTypeEnum("type").notNull(),
    counterpartType: counterpartTypeEnum("counterpart_type"),
    counterpartDocumentHash: text("counterpart_document_hash"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
    // The provider no longer has it. Never deleted: it can come back under the same id.
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bank_transaction_account_provider_transaction_uidx").on(
      table.accountId,
      table.providerTransactionId,
    ),
    index("bank_transaction_account_date_idx").on(table.accountId, table.date),
  ],
);
