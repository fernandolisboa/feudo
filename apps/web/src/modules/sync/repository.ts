import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  notExists,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  accountKind,
  MAX_REPLACEMENT_DATE_GAP_DAYS,
  resolveAccountPeople,
  shiftIsoDate,
  type AccountKind,
  type ReconnectedAccount,
  type ReconnectedAccountMatch,
  type ReplaceableTransaction,
  type StoredReconnectedAccount,
} from "@feudo/core";

import { member, organization, user } from "@/modules/auth/schema";
import { householdIsNotPendingDeletion, lockMembershipScope } from "@/modules/households";

import {
  bankAccount,
  bankAccountPerson,
  bankConnection,
  bankConnectionConsent,
  bankTransaction,
  manualSyncTrigger,
  providerAuthAttempt,
  providerCredential,
  separateAccountPair,
} from "./schema";

import type { DatabaseOrTransaction } from "@/platform/db/client";
import type { HouseholdScope } from "@/modules/households";
import type {
  AccountType,
  NormalizedAccount,
  NormalizedTransaction,
  RateType,
} from "./provider/provider";
import { accountAsOf } from "./freshness";
import type { UserScope } from "./scope";
import type { SharedKind } from "./validation";
import type { ConnectionSyncFailure } from "./sync-status";

// Every method runs equally on the pooled connection or inside a transaction
// it opened, so a service can group several writes into one commit.
export type Database = DatabaseOrTransaction;

export type DataProviderKind = "pluggy";

export type StoredCredential = {
  id: string;
  provider: DataProviderKind;
  ciphertext: string;
  lastValidatedAt: Date;
};

export type ConsentRecord = {
  id: string;
  scopeVersion: string;
  acceptedAt: Date;
  used: boolean;
};

export type ConnectionSummary = {
  id: string;
  provider: DataProviderKind;
  providerItemId: string;
  institutionName: string;
  lastSyncedAt: Date | null;
  lastSyncError: string | null;
  accountsCount: number;
  defaultHouseholdName: string | null;
  createdAt: Date;
};

export type OwnedConnection = {
  id: string;
  provider: DataProviderKind;
  providerItemId: string;
  institutionName: string;
  consentId: string;
};

export type NewConnection = {
  provider: DataProviderKind;
  providerItemId: string;
  institutionName: string;
  institutionProviderId: string;
  consentId: string;
  defaultHousehold: HouseholdScope;
};

export type OwnedAccount = {
  id: string;
  connectionId: string;
  name: string;
  type: AccountType;
  householdId: string | null;
  householdName: string | null;
  heldOut: HeldOutAccount | null;
};

export type HeldOutAccount = {
  householdId: string;
  householdName: string;
  sameAs: { institutionName: string; personName: string; isOwn: boolean; closed: boolean } | null;
};

export type MoveAccountResult = "ok" | "not_found";

export type CopyAccount = {
  id: string;
  closed: boolean;
  asOf: Date;
  createdAt: Date;
  name: string;
  providerAccountId: string;
  connectionId: string;
  institutionName: string;
  connectedByUserId: string;
  connectedByName: string;
  type: AccountType;
  balanceCentavos: number;
  currency: string;
  dueDate: string | null;
};

export type ComparableAccount = CopyAccount & { account: StoredReconnectedAccount };

export type CopyGroup = { counted: CopyAccount; copies: CopyAccount[] };

export type AccountComparison = {
  like: readonly Pick<ReconnectedAccount, "type" | "currency">[];
  since: string;
};

export type AccountToMove = {
  connectionId: string;
  householdId: string | null;
  heldOutHouseholdId: string | null;
  type: AccountType;
  currency: string;
};

const copyColumns = {
  stored: bankAccount,
  institutionName: bankConnection.institutionName,
  connectedByUserId: bankConnection.userId,
  connectedByName: user.name,
  connectionSyncedAt: bankConnection.lastSyncedAt,
  providerUpdatedAt: bankConnection.providerUpdatedAt,
};

function selectCopies(db: Database) {
  return db
    .select(copyColumns)
    .from(bankAccount)
    .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
    .innerJoin(user, eq(user.id, bankConnection.userId));
}

function toCopy({
  stored,
  connectionSyncedAt,
  providerUpdatedAt,
  ...owner
}: Awaited<ReturnType<typeof selectCopies>>[number]): CopyAccount {
  return {
    ...owner,
    id: stored.id,
    closed: stored.closedAt !== null,
    asOf: accountAsOf({ syncedAt: stored.syncedAt, connectionSyncedAt, providerUpdatedAt }),
    createdAt: stored.createdAt,
    name: stored.name,
    providerAccountId: stored.providerAccountId,
    connectionId: stored.connectionId,
    type: stored.type,
    balanceCentavos: stored.balanceCentavos,
    currency: stored.currency,
    dueDate: stored.dueDate,
  };
}

// Each account with its live rows from `since` on. The scope is its own
// parameter because `where(undefined)` would read every tenant's accounts.
async function readStoredAccounts(
  db: Database,
  scoped: SQL,
  filters: readonly (SQL | undefined)[],
  since: string,
  keyOf: (account: typeof bankAccount.$inferSelect) => string,
): Promise<ComparableAccount[]> {
  const accounts = await selectCopies(db)
    .where(and(scoped, ...filters))
    .orderBy(asc(bankAccount.createdAt), asc(bankAccount.providerAccountId));
  if (accounts.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      accountId: bankTransaction.accountId,
      key: bankTransaction.providerTransactionId,
      type: bankTransaction.type,
      amountCentavos: bankTransaction.amountCentavos,
      currency: bankTransaction.currency,
      date: bankTransaction.date,
      occurredAt: bankTransaction.occurredAt,
      description: bankTransaction.description,
    })
    .from(bankTransaction)
    .where(
      and(
        inArray(
          bankTransaction.accountId,
          accounts.map(({ stored }) => stored.id),
        ),
        isNull(bankTransaction.removedAt),
        gte(bankTransaction.date, since),
      ),
    )
    .orderBy(asc(bankTransaction.date), asc(bankTransaction.providerTransactionId));
  return accounts.map((row) => ({
    ...toCopy(row),
    account: {
      key: keyOf(row.stored),
      type: row.stored.type,
      productType: row.stored.productType,
      name: row.stored.name,
      currency: row.stored.currency,
      balanceCentavos: row.stored.balanceCentavos,
      holderDocumentHash: row.stored.holderDocumentHash,
      dueDate: row.stored.dueDate,
      acquisitionDate: row.stored.acquisitionDate,
      closed: row.stored.closedAt !== null,
      transactions: rows.filter((transaction) => transaction.accountId === row.stored.id),
    },
  }));
}

function likeAccounts(like: AccountComparison["like"]): SQL | undefined {
  return and(
    inArray(bankAccount.type, [...new Set(like.map((account) => account.type))]),
    inArray(bankAccount.currency, [...new Set(like.map((account) => account.currency))]),
  );
}

// A write that Postgres accepted but returned nothing for, or a consent
// handed in that the scope cannot see: both mean a caller broke an
// invariant, so they surface as a named error rather than a bare one.
export class SyncRepositoryInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncRepositoryInvariantError";
  }
}

export class ConnectionNotOwnedError extends Error {
  constructor(connectionId: string) {
    super(`Connection ${connectionId} does not belong to the scoped user.`);
    this.name = "ConnectionNotOwnedError";
  }
}

// The connection now reads another item than the one the caller read it from.
export class ConnectionItemChangedError extends Error {
  constructor(connectionId: string) {
    super(`Connection ${connectionId} no longer reads that item.`);
    this.name = "ConnectionItemChangedError";
  }
}

const REMOVED_RECHECK_LIMIT = 200;

function providerIdsOf(rows: { providerTransactionId: string }[]): string[] {
  return rows.map((row) => row.providerTransactionId);
}

// Every method is scoped by the user closed over at construction (ADR-0001):
// none takes a user id, and a connection id is only ever honoured after the
// row is re-read under that same scope.
export function createSyncUserRepository(scope: UserScope) {
  async function requireOwnedConnection(
    db: Database,
    connectionId: string,
  ): Promise<OwnedConnection> {
    const connection = await findConnection(db, connectionId);
    if (!connection) {
      throw new ConnectionNotOwnedError(connectionId);
    }
    return connection;
  }

  async function findConnection(
    db: Database,
    connectionId: string,
  ): Promise<OwnedConnection | undefined> {
    const rows = await db
      .select({
        id: bankConnection.id,
        provider: bankConnection.provider,
        providerItemId: bankConnection.providerItemId,
        institutionName: bankConnection.institutionName,
        consentId: bankConnection.consentId,
      })
      .from(bankConnection)
      .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.userId, scope.userId)))
      .limit(1);
    return rows[0];
  }

  function selectTransactionIds(
    db: Database,
    connectionId: string,
    providerAccountId: string,
    condition: SQL | undefined,
  ) {
    return db
      .select({ providerTransactionId: bankTransaction.providerTransactionId })
      .from(bankTransaction)
      .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
      .where(
        and(
          eq(bankAccount.connectionId, connectionId),
          eq(bankAccount.providerAccountId, providerAccountId),
          condition,
        ),
      );
  }

  return {
    async countAuthAttemptsSince(db: Database, since: Date): Promise<number> {
      const [row] = await db
        .select({ total: count() })
        .from(providerAuthAttempt)
        .where(
          and(
            eq(providerAuthAttempt.userId, scope.userId),
            gte(providerAuthAttempt.attemptedAt, since),
          ),
        );
      return row?.total ?? 0;
    },

    async recordAuthAttempt(db: Database): Promise<void> {
      await db.insert(providerAuthAttempt).values({ userId: scope.userId });
    },

    async getCredential(db: Database): Promise<StoredCredential | undefined> {
      const rows = await db
        .select({
          id: providerCredential.id,
          provider: providerCredential.provider,
          ciphertext: providerCredential.ciphertext,
          lastValidatedAt: providerCredential.lastValidatedAt,
        })
        .from(providerCredential)
        .where(eq(providerCredential.userId, scope.userId))
        .limit(1);
      return rows[0];
    },

    async saveCredential(
      db: Database,
      input: { provider: DataProviderKind; ciphertext: string; validatedAt: Date },
    ): Promise<void> {
      await db
        .insert(providerCredential)
        .values({
          userId: scope.userId,
          provider: input.provider,
          ciphertext: input.ciphertext,
          lastValidatedAt: input.validatedAt,
        })
        .onConflictDoUpdate({
          target: [providerCredential.userId, providerCredential.provider],
          set: { ciphertext: input.ciphertext, lastValidatedAt: input.validatedAt },
        });
    },

    async deleteCredential(db: Database): Promise<boolean> {
      const deleted = await db
        .delete(providerCredential)
        .where(eq(providerCredential.userId, scope.userId))
        .returning({ id: providerCredential.id });
      return deleted.length > 0;
    },

    async createConsent(
      db: Database,
      input: { scopeVersion: string; scopeText: string },
    ): Promise<string> {
      const [row] = await db
        .insert(bankConnectionConsent)
        .values({ userId: scope.userId, ...input })
        .returning({ id: bankConnectionConsent.id });
      if (!row) {
        throw new SyncRepositoryInvariantError("consent insert returned no row");
      }
      return row.id;
    },

    async findConsent(db: Database, consentId: string): Promise<ConsentRecord | undefined> {
      const rows = await db
        .select({
          id: bankConnectionConsent.id,
          scopeVersion: bankConnectionConsent.scopeVersion,
          acceptedAt: bankConnectionConsent.acceptedAt,
          used: exists(
            db
              .select({ id: bankConnection.id })
              .from(bankConnection)
              .where(eq(bankConnection.consentId, bankConnectionConsent.id)),
          ).mapWith(Boolean),
        })
        .from(bankConnectionConsent)
        .where(
          and(
            eq(bankConnectionConsent.id, consentId),
            eq(bankConnectionConsent.userId, scope.userId),
          ),
        )
        .limit(1);
      return rows[0];
    },

    async listConnections(db: Database): Promise<ConnectionSummary[]> {
      const rows = await db
        .select({
          id: bankConnection.id,
          provider: bankConnection.provider,
          providerItemId: bankConnection.providerItemId,
          institutionName: bankConnection.institutionName,
          lastSyncedAt: bankConnection.lastSyncedAt,
          lastSyncError: bankConnection.lastSyncError,
          accountsCount: count(bankAccount.id),
          defaultHouseholdName: organization.name,
          createdAt: bankConnection.createdAt,
        })
        .from(bankConnection)
        .leftJoin(bankAccount, eq(bankAccount.connectionId, bankConnection.id))
        .leftJoin(
          organization,
          and(
            eq(organization.id, bankConnection.defaultHouseholdId),
            householdIsNotPendingDeletion(),
          ),
        )
        .where(eq(bankConnection.userId, scope.userId))
        .groupBy(bankConnection.id, organization.name)
        .orderBy(bankConnection.createdAt);
      return rows;
    },

    findConnection,

    async findConnectionByItem(
      db: Database,
      provider: DataProviderKind,
      providerItemId: string,
    ): Promise<OwnedConnection | undefined> {
      const rows = await db
        .select({
          id: bankConnection.id,
          provider: bankConnection.provider,
          providerItemId: bankConnection.providerItemId,
          institutionName: bankConnection.institutionName,
          consentId: bankConnection.consentId,
        })
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.userId, scope.userId),
            eq(bankConnection.provider, provider),
            eq(bankConnection.providerItemId, providerItemId),
          ),
        )
        .limit(1);
      return rows[0];
    },

    async createConnection(db: Database, input: NewConnection): Promise<string> {
      const consent = await this.findConsent(db, input.consentId);
      if (!consent || consent.used) {
        throw new SyncRepositoryInvariantError("consent is not the scoped user's, or already used");
      }
      const { defaultHousehold, ...connection } = input;
      const membership = await lockMembershipScope(db, scope.userId, defaultHousehold.householdId);
      const [row] = await db
        .insert(bankConnection)
        .values({
          userId: scope.userId,
          ...connection,
          defaultHouseholdId: membership?.householdId ?? null,
        })
        .returning({ id: bankConnection.id });
      if (!row) {
        throw new SyncRepositoryInvariantError("connection insert returned no row");
      }
      return row.id;
    },

    // Deletes the connection (its accounts cascade) and, in the same
    // transaction, its consent row: a consent backs exactly one connection
    // (ADR-0008), so it never survives it.
    async deleteConnection(db: Database, connectionId: string): Promise<boolean> {
      return db.transaction(async (tx) => {
        // The consent the row holds now: a replacement may have just changed it.
        const [deleted] = await tx
          .delete(bankConnection)
          .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.userId, scope.userId)))
          .returning({ consentId: bankConnection.consentId });
        if (!deleted) {
          return false;
        }
        await tx
          .delete(bankConnectionConsent)
          .where(eq(bankConnectionConsent.id, deleted.consentId));
        return true;
      });
    },

    async renameConnection(
      db: Database,
      connectionId: string,
      institutionName: string,
    ): Promise<boolean> {
      const rows = await db
        .update(bankConnection)
        .set({ institutionName })
        .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.userId, scope.userId)))
        .returning({ id: bankConnection.id });
      return rows.length > 0;
    },

    async markSynced(
      db: Database,
      connectionId: string,
      result: { syncedAt: Date; error: string | null; providerUpdatedAt?: Date | null },
    ): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      await db
        .update(bankConnection)
        .set({
          lastSyncedAt: result.syncedAt,
          lastSyncError: result.error,
          ...(result.providerUpdatedAt ? { providerUpdatedAt: result.providerUpdatedAt } : {}),
          ...(result.error === null ? { consecutiveSyncFailures: 0 } : {}),
        })
        .where(eq(bankConnection.id, connectionId));
    },

    // New accounts land in the connection's default household with the
    // default label, or unassigned when its owner is no longer a member
    // there; an account seen before keeps its household and label and only
    // refreshes what the provider publishes. The membership check and the
    // insert share one transaction (a savepoint inside a caller's), so the
    // share lock on the owner's member row stops a concurrent leave or
    // removal from committing in between and landing a new account in a
    // household its owner just left (#74; member_departure_trigger clears
    // the rest).
    async upsertAccounts(
      db: Database,
      connectionId: string,
      accounts: NormalizedAccount[],
      options: { syncedAt: Date },
    ): Promise<number> {
      await requireOwnedConnection(db, connectionId);
      // One statement cannot touch the same conflict target twice, and a
      // provider may list the same account under two listings.
      // Sorted by code unit, as member_departure_trigger orders them with
      // COLLATE "C", so a sync and a leave lock rows in the same order and
      // wait on each other instead of deadlocking.
      const unique = [
        ...new Map(accounts.map((account) => [account.providerAccountId, account])).values(),
      ].sort((a, b) => (a.providerAccountId < b.providerAccountId ? -1 : 1));
      if (unique.length === 0) {
        return 0;
      }
      await db.transaction(async (tx) => {
        const [connection] = await tx
          .select({ defaultHouseholdId: bankConnection.defaultHouseholdId })
          .from(bankConnection)
          .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.userId, scope.userId)))
          .limit(1);
        const assigned = connection?.defaultHouseholdId
          ? await lockMembershipScope(tx, scope.userId, connection.defaultHouseholdId)
          : null;
        await tx
          .insert(bankAccount)
          .values(
            unique.map((account) => ({
              connectionId,
              householdId: assigned?.householdId ?? null,
              providerAccountId: account.providerAccountId,
              type: account.type,
              productType: account.productType,
              name: account.name,
              balanceCentavos: account.balanceCentavos,
              currency: account.currency,
              holderDocumentHash: account.holderDocumentHash,
              holderIsCompany: account.holderIsCompany,
              ratePpm: account.ratePpm,
              spreadPpm: account.spreadPpm,
              rateType: account.rateType,
              dueDate: account.dueDate,
              acquisitionDate: account.acquisitionDate,
              issuerName: account.issuerName,
              issuerCnpj: account.issuerCnpj,
              syncedAt: options.syncedAt,
            })),
          )
          .onConflictDoUpdate({
            target: [bankAccount.connectionId, bankAccount.providerAccountId],
            set: {
              type: sql`excluded.type`,
              productType: sql`excluded.product_type`,
              name: sql`excluded.name`,
              balanceCentavos: sql`excluded.balance_centavos`,
              currency: sql`excluded.currency`,
              holderDocumentHash: sql`excluded.holder_document_hash`,
              holderIsCompany: sql`excluded.holder_is_company`,
              ratePpm: sql`excluded.rate_ppm`,
              spreadPpm: sql`excluded.spread_ppm`,
              rateType: sql`excluded.rate_type`,
              dueDate: sql`excluded.due_date`,
              acquisitionDate: sql`excluded.acquisition_date`,
              issuerName: sql`excluded.issuer_name`,
              issuerCnpj: sql`excluded.issuer_cnpj`,
              syncedAt: sql`excluded.synced_at`,
              closedAt: sql`null`,
            },
          });
      });
      return unique.length;
    },

    // A successful snapshot is the provider's whole list for the connection,
    // so an account missing from it was closed or fully redeemed there
    // (#102). It is zeroed and stamped closed, never deleted, so its
    // transactions and marks stay. Only rows still open are stamped, so the
    // date stays the first sync that missed it.
    async closeUnlistedAccounts(
      db: Database,
      connectionId: string,
      listedProviderAccountIds: string[],
      options: { closedAt: Date },
    ): Promise<number> {
      await requireOwnedConnection(db, connectionId);
      const closed = await db
        .update(bankAccount)
        .set({ balanceCentavos: 0, closedAt: options.closedAt })
        .where(
          and(
            eq(bankAccount.connectionId, connectionId),
            isNull(bankAccount.closedAt),
            notInArray(bankAccount.providerAccountId, listedProviderAccountIds),
          ),
        )
        .returning({ id: bankAccount.id });
      return closed.length;
    },

    // The provider accounts whose ledger already holds rows, removed ones
    // included: what decides each account's read window. A connection can carry
    // a successful sync time and no transactions at all, and an account can be
    // new on an old connection.
    async listAccountsWithHistory(db: Database, connectionId: string): Promise<Set<string>> {
      await requireOwnedConnection(db, connectionId);
      const rows = await db
        .selectDistinct({ providerAccountId: bankAccount.providerAccountId })
        .from(bankTransaction)
        .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
        .where(eq(bankAccount.connectionId, connectionId));
      return new Set(rows.map((row) => row.providerAccountId));
    },

    async listLiveTransactionIds(
      db: Database,
      connectionId: string,
      providerAccountId: string,
      dated: { since: string; around: { from: string; to: string }[] },
    ): Promise<string[]> {
      await requireOwnedConnection(db, connectionId);
      const rows = await selectTransactionIds(
        db,
        connectionId,
        providerAccountId,
        and(
          isNull(bankTransaction.removedAt),
          or(
            isNull(bankAccount.reconcileFrom),
            gte(bankTransaction.date, bankAccount.reconcileFrom),
          ),
          or(
            gte(bankTransaction.date, dated.since),
            ...dated.around.map((range) =>
              and(gte(bankTransaction.date, range.from), lte(bankTransaction.date, range.to)),
            ),
          ),
        ),
      );
      return providerIdsOf(rows);
    },

    async listRemovedTransactionIds(
      db: Database,
      connectionId: string,
      providerAccountId: string,
      removed: { since: Date; itemReplacedAt: Date | null },
    ): Promise<string[]> {
      await requireOwnedConnection(db, connectionId);
      return selectTransactionIds(
        db,
        connectionId,
        providerAccountId,
        and(
          gte(bankTransaction.removedAt, removed.since),
          // Removed by then, a row carries the replaced item's id.
          removed.itemReplacedAt
            ? gt(bankTransaction.removedAt, removed.itemReplacedAt)
            : undefined,
        ),
      )
        .orderBy(desc(bankTransaction.removedAt))
        .limit(REMOVED_RECHECK_LIMIT)
        .then(providerIdsOf);
    },

    async listReplacementCandidates(
      db: Database,
      connectionId: string,
      removedSince: Date,
    ): Promise<{
      removed: (ReplaceableTransaction & { removedAt: Date | null })[];
      live: ReplaceableTransaction[];
    }> {
      await requireOwnedConnection(db, connectionId);
      const select = (condition: SQL | undefined) =>
        db
          .select({
            id: bankTransaction.id,
            accountId: bankTransaction.accountId,
            type: bankTransaction.type,
            amountCentavos: bankTransaction.amountCentavos,
            currency: bankTransaction.currency,
            date: bankTransaction.date,
            description: bankTransaction.description,
            counterpartDocumentHash: bankTransaction.counterpartDocumentHash,
            firstSeenAt: bankTransaction.createdAt,
            // Rows stored before created_at meant first seen carry the time of
            // their write, later than synced_at. Taking it here too keeps rows
            // written together from looking as if one appeared after the other.
            lastSeenAt:
              sql<Date>`greatest(${bankTransaction.createdAt}, ${bankTransaction.syncedAt})`.mapWith(
                bankTransaction.createdAt,
              ),
            removedAt: bankTransaction.removedAt,
          })
          .from(bankTransaction)
          .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
          .where(and(eq(bankAccount.connectionId, connectionId), condition));

      const removed = await select(gte(bankTransaction.removedAt, removedSince));
      if (removed.length === 0) {
        return { removed, live: [] };
      }
      const dates = removed.map((row) => row.date).sort();
      const live = await select(
        and(
          isNull(bankTransaction.removedAt),
          inArray(bankTransaction.accountId, [...new Set(removed.map((row) => row.accountId))]),
          inArray(bankTransaction.amountCentavos, [
            ...new Set(removed.map((row) => row.amountCentavos)),
          ]),
          gte(bankTransaction.date, shiftIsoDate(dates[0] ?? "", -MAX_REPLACEMENT_DATE_GAP_DAYS)),
          lte(
            bankTransaction.date,
            shiftIsoDate(dates.at(-1) ?? "", MAX_REPLACEMENT_DATE_GAP_DAYS),
          ),
        ),
      );
      return { removed, live };
    },

    // Marks, never deletes, so a row keeps its category, marks and links.
    async markTransactionsRemoved(
      db: Database,
      connectionId: string,
      removals: { providerAccountId: string; providerTransactionIds: string[] }[],
      options: { removedAt: Date },
    ): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      for (const removal of removals) {
        await db
          .update(bankTransaction)
          .set({ removedAt: options.removedAt })
          .where(
            and(
              inArray(bankTransaction.providerTransactionId, removal.providerTransactionIds),
              isNull(bankTransaction.removedAt),
              inArray(
                bankTransaction.accountId,
                db
                  .select({ id: bankAccount.id })
                  .from(bankAccount)
                  .where(
                    and(
                      eq(bankAccount.connectionId, connectionId),
                      eq(bankAccount.providerAccountId, removal.providerAccountId),
                    ),
                  ),
              ),
            ),
          );
      }
    },

    // Only while it still holds the value this run read, so a re-read requested
    // in the meantime is left for the next one.
    async clearRereadSince(db: Database, connectionId: string, readValue: string): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      await db
        .update(bankConnection)
        .set({ rereadSince: null })
        .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.rereadSince, readValue)));
    },

    // A transaction lands under the account row this connection holds for its
    // provider account; one for an account the connection does not hold is
    // dropped, since accounts are always upserted first in the same sync. A
    // provider transaction seen before refreshes and never duplicates.
    async upsertTransactions(
      db: Database,
      connectionId: string,
      transactions: NormalizedTransaction[],
      options: { syncedAt: Date },
    ): Promise<number> {
      await requireOwnedConnection(db, connectionId);
      const accounts = await db
        .select({
          id: bankAccount.id,
          providerAccountId: bankAccount.providerAccountId,
          reconcileFrom: bankAccount.reconcileFrom,
        })
        .from(bankAccount)
        .where(eq(bankAccount.connectionId, connectionId));
      const accountByProvider = new Map(
        accounts.map((account) => [account.providerAccountId, account]),
      );
      const unique = new Map<string, typeof bankTransaction.$inferInsert>();
      // Before reconcile_from: the replaced item's rows.
      const beforeItem = new Set<string>();
      for (const transaction of transactions) {
        const account = accountByProvider.get(transaction.providerAccountId);
        if (!account) {
          continue;
        }
        const accountId = account.id;
        if (account.reconcileFrom && transaction.date < account.reconcileFrom) {
          beforeItem.add(`${accountId}:${transaction.providerTransactionId}`);
        }
        unique.set(`${accountId}:${transaction.providerTransactionId}`, {
          accountId,
          providerTransactionId: transaction.providerTransactionId,
          date: transaction.date,
          occurredAt: transaction.occurredAt,
          amountCentavos: transaction.amountCentavos,
          currency: transaction.currency,
          description: transaction.description,
          providerCategory: transaction.providerCategory,
          type: transaction.type,
          counterpartType: transaction.counterpartType,
          counterpartDocumentHash: transaction.counterpartDocumentHash,
          syncedAt: options.syncedAt,
          // Never updated: with synced_at, when the provider first and last returned the row.
          createdAt: options.syncedAt,
        });
      }
      const unknown = [...beforeItem].flatMap((key) => unique.get(key) ?? []);
      for (let start = 0; start < unknown.length; start += TRANSACTION_UPSERT_CHUNK) {
        const chunk = unknown.slice(start, start + TRANSACTION_UPSERT_CHUNK);
        const stored = await db
          .select({
            accountId: bankTransaction.accountId,
            providerTransactionId: bankTransaction.providerTransactionId,
          })
          .from(bankTransaction)
          .where(
            and(
              inArray(bankTransaction.accountId, [...new Set(chunk.map((row) => row.accountId))]),
              inArray(
                bankTransaction.providerTransactionId,
                chunk.map((row) => row.providerTransactionId),
              ),
            ),
          );
        for (const row of stored) {
          beforeItem.delete(`${row.accountId}:${row.providerTransactionId}`);
        }
      }
      for (const key of beforeItem) {
        unique.delete(key);
      }
      const rows = [...unique.values()];
      for (let start = 0; start < rows.length; start += TRANSACTION_UPSERT_CHUNK) {
        await db
          .insert(bankTransaction)
          .values(rows.slice(start, start + TRANSACTION_UPSERT_CHUNK))
          .onConflictDoUpdate({
            target: [bankTransaction.accountId, bankTransaction.providerTransactionId],
            set: {
              date: sql`excluded.date`,
              occurredAt: sql`excluded.occurred_at`,
              amountCentavos: sql`excluded.amount_centavos`,
              currency: sql`excluded.currency`,
              description: sql`excluded.description`,
              providerCategory: sql`excluded.provider_category`,
              type: sql`excluded.type`,
              counterpartType: sql`excluded.counterpart_type`,
              counterpartDocumentHash: sql`excluded.counterpart_document_hash`,
              syncedAt: sql`excluded.synced_at`,
              removedAt: sql`null`,
            },
          });
      }
      return rows.length;
    },

    async listOwnedAccounts(db: Database): Promise<OwnedAccount[]> {
      const heldOutHousehold = alias(organization, "held_out_household");
      const counted = alias(bankAccount, "counted_account");
      const countedConnection = alias(bankConnection, "counted_connection");
      const countedOwner = alias(user, "counted_owner");
      const rows = await db
        .select({
          id: bankAccount.id,
          connectionId: bankAccount.connectionId,
          name: bankAccount.name,
          type: bankAccount.type,
          householdId: bankAccount.householdId,
          householdName: organization.name,
          heldOutHouseholdId: heldOutHousehold.id,
          heldOutHouseholdName: heldOutHousehold.name,
          countedClosedAt: counted.closedAt,
          countedInstitutionName: countedConnection.institutionName,
          countedPersonId: countedOwner.id,
          countedPersonName: countedOwner.name,
        })
        .from(bankAccount)
        .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
        .leftJoin(organization, eq(organization.id, bankAccount.householdId))
        .leftJoin(heldOutHousehold, eq(heldOutHousehold.id, bankAccount.heldOutHouseholdId))
        .leftJoin(counted, eq(counted.id, bankAccount.sameAsAccountId))
        // Another person's only while it is in the household this one is out of.
        .leftJoin(
          countedConnection,
          and(
            eq(countedConnection.id, counted.connectionId),
            or(
              eq(countedConnection.userId, scope.userId),
              eq(counted.householdId, bankAccount.heldOutHouseholdId),
            ),
          ),
        )
        .leftJoin(countedOwner, eq(countedOwner.id, countedConnection.userId))
        .where(eq(bankConnection.userId, scope.userId))
        .orderBy(bankAccount.type, bankAccount.name);
      return rows.map((row) => ({
        id: row.id,
        connectionId: row.connectionId,
        name: row.name,
        type: row.type,
        householdId: row.householdId,
        householdName: row.householdName,
        heldOut:
          row.heldOutHouseholdId === null || row.heldOutHouseholdName === null
            ? null
            : {
                householdId: row.heldOutHouseholdId,
                householdName: row.heldOutHouseholdName,
                sameAs:
                  row.countedInstitutionName !== null && row.countedPersonName !== null
                    ? {
                        institutionName: row.countedInstitutionName,
                        personName: row.countedPersonName,
                        isOwn: row.countedPersonId === scope.userId,
                        closed: row.countedClosedAt !== null,
                      }
                    : null,
              },
      }));
    },

    // Locks the connection, the order a sync takes the two rows in.
    // The caller holds the membership lock that built the scope.
    async returnHeldOut(
      db: Database,
      accountId: string,
      destination: HouseholdScope,
    ): Promise<string | null> {
      const [returned] = await db
        .update(bankAccount)
        .set({
          householdId: destination.householdId,
          heldOutHouseholdId: null,
          sameAsAccountId: null,
        })
        .where(
          and(
            eq(bankAccount.id, accountId),
            eq(bankAccount.heldOutHouseholdId, destination.householdId),
            inArray(
              bankAccount.connectionId,
              db
                .select({ id: bankConnection.id })
                .from(bankConnection)
                .where(eq(bankConnection.userId, scope.userId)),
            ),
          ),
        )
        .returning({ name: bankAccount.name });
      return returned?.name ?? null;
    },

    async findHeldOut(
      db: Database,
      accountId: string,
    ): Promise<{ householdId: string; sameAsAccountId: string | null } | undefined> {
      const [held] = await db
        .select({
          householdId: bankAccount.heldOutHouseholdId,
          sameAsAccountId: bankAccount.sameAsAccountId,
        })
        .from(bankAccount)
        .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
        .where(and(eq(bankAccount.id, accountId), eq(bankConnection.userId, scope.userId)));
      return held?.householdId ? { ...held, householdId: held.householdId } : undefined;
    },

    // The destination arrives as a scope, and households.lockMembershipScope
    // is the only thing that builds one from an id the owner picked: the
    // caller holds that lock in the same transaction as this write (#13).
    // The connection's default household follows the account, so accounts
    // the provider lists later join where their owner last put one (#76).
    async moveAccount(
      db: Database,
      accountId: string,
      destination: HouseholdScope,
    ): Promise<MoveAccountResult> {
      // The connection first, the order a sync locks them in.
      const [connection] = await db
        .update(bankConnection)
        .set({ defaultHouseholdId: destination.householdId })
        .where(
          and(
            eq(bankConnection.userId, scope.userId),
            inArray(
              bankConnection.id,
              db
                .select({ id: bankAccount.connectionId })
                .from(bankAccount)
                .where(eq(bankAccount.id, accountId)),
            ),
          ),
        )
        .returning({ id: bankConnection.id });
      if (!connection) {
        return "not_found";
      }
      await db
        .update(bankAccount)
        .set({
          householdId: destination.householdId,
          heldOutHouseholdId: null,
          sameAsAccountId: null,
        })
        .where(and(eq(bankAccount.id, accountId), eq(bankAccount.connectionId, connection.id)));
      return "ok";
    },

    // Taken first by every write of what was read from an item, so a sync and a
    // replacement of the item never interleave. The member row is share-locked
    // before it, the order a leave takes them in (member_departure_trigger).
    async lockConnectionItem(
      db: Database,
      connectionId: string,
      providerItemId: string,
    ): Promise<void> {
      if ((await this.lockConnection(db, connectionId)) !== providerItemId) {
        throw new ConnectionItemChangedError(connectionId);
      }
    },

    // The member rows of every household the connection reaches, then the
    // connection.
    async lockConnection(db: Database, connectionId: string): Promise<string> {
      const owned = and(
        eq(bankConnection.id, connectionId),
        eq(bankConnection.userId, scope.userId),
      );
      if (await findConnection(db, connectionId)) {
        await this.lockMemberships(db, await this.listHouseholdIdsToCompare(db, connectionId));
      }
      const [locked] = await db
        .select({ providerItemId: bankConnection.providerItemId })
        .from(bankConnection)
        .where(owned)
        .for("update");
      if (!locked) {
        throw new ConnectionNotOwnedError(connectionId);
      }
      return locked.providerItemId;
    },

    async listReconnectionAccounts(
      db: Database,
      connectionId: string,
      since: string,
    ): Promise<StoredReconnectedAccount[]> {
      await requireOwnedConnection(db, connectionId);
      const accounts = await readStoredAccounts(
        db,
        eq(bankAccount.connectionId, connectionId),
        [],
        since,
        (account) => account.providerAccountId,
      );
      return accounts.map(({ account }) => account);
    },

    // Two connections made at once must not both find nothing to clash with.
    // Only inside a transaction.
    async lockOwner(db: Database): Promise<void> {
      await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, scope.userId))
        .for("no key update");
    },

    // The user's own accounts, whatever household they are in.
    async listAccountsToCompare(
      db: Database,
      comparison: AccountComparison & { accountId?: string },
    ): Promise<ComparableAccount[]> {
      return readStoredAccounts(
        db,
        eq(bankConnection.userId, scope.userId),
        [
          likeAccounts(comparison.like),
          comparison.accountId ? eq(bankAccount.id, comparison.accountId) : undefined,
        ],
        comparison.since,
        (account) => account.id,
      );
    },

    async listAccountIdsByProvider(
      db: Database,
      connectionId: string,
    ): Promise<Map<string, string>> {
      await requireOwnedConnection(db, connectionId);
      const rows = await db
        .select({ id: bankAccount.id, providerAccountId: bankAccount.providerAccountId })
        .from(bankAccount)
        .where(eq(bankAccount.connectionId, connectionId));
      return new Map(rows.map((row) => [row.providerAccountId, row.id]));
    },

    // Every household whose comparison a write of the connection can reach.
    async listHouseholdIdsToCompare(db: Database, connectionId: string): Promise<string[]> {
      await requireOwnedConnection(db, connectionId);
      const accounts = await db
        .select({ assigned: bankAccount.householdId, heldOut: bankAccount.heldOutHouseholdId })
        .from(bankAccount)
        .where(eq(bankAccount.connectionId, connectionId));
      const ids = [
        await this.findDefaultHouseholdId(db, connectionId),
        ...accounts.flatMap((account) => [account.assigned, account.heldOut]),
      ];
      return [...new Set(ids.flatMap((id) => (id === null ? [] : [id])))].sort();
    },

    async findDefaultHouseholdId(db: Database, connectionId: string): Promise<string | null> {
      const [row] = await db
        .select({ defaultHouseholdId: bankConnection.defaultHouseholdId })
        .from(bankConnection)
        .where(and(eq(bankConnection.id, connectionId), eq(bankConnection.userId, scope.userId)));
      return row?.defaultHouseholdId ?? null;
    },

    async findAccountHouseholdId(db: Database, accountId: string): Promise<string | null> {
      const [row] = await db
        .select({
          householdId: bankAccount.householdId,
          heldOutHouseholdId: bankAccount.heldOutHouseholdId,
        })
        .from(bankAccount)
        .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
        .where(and(eq(bankAccount.id, accountId), eq(bankConnection.userId, scope.userId)));
      return row?.householdId ?? row?.heldOutHouseholdId ?? null;
    },

    // Before the connection row: member_departure_trigger reaches the accounts
    // and the connection only after the member row, so a departure waits here
    // instead of deadlocking. Every member row of the households the user is in,
    // in one id order and before any of them is locked alone, the order a change
    // of roles takes them in. A household pending deletion counts too, since its
    // purge ends the membership.
    async lockMemberships(db: Database, householdIds: readonly string[]): Promise<void> {
      if (householdIds.length === 0) {
        return;
      }
      await db
        .select({ id: member.id })
        .from(member)
        .where(
          and(
            inArray(member.organizationId, [...householdIds]),
            inArray(
              member.organizationId,
              db
                .select({ id: member.organizationId })
                .from(member)
                .where(eq(member.userId, scope.userId)),
            ),
          ),
        )
        .orderBy(asc(member.organizationId), asc(member.id))
        .for("key share");
    },

    // The account is read after the lock is held: a query that waited for the
    // lock returns the other tables' rows as they were before the wait.
    async lockAccountToMove(db: Database, accountId: string): Promise<AccountToMove | undefined> {
      const [connection] = await db
        .select({ id: bankConnection.id })
        .from(bankAccount)
        .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
        .where(and(eq(bankAccount.id, accountId), eq(bankConnection.userId, scope.userId)))
        .for("update", { of: bankConnection });
      if (!connection) {
        return undefined;
      }
      const [row] = await db
        .select({
          connectionId: bankAccount.connectionId,
          householdId: bankAccount.householdId,
          heldOutHouseholdId: bankAccount.heldOutHouseholdId,
          type: bankAccount.type,
          currency: bankAccount.currency,
        })
        .from(bankAccount)
        .where(and(eq(bankAccount.id, accountId), eq(bankAccount.connectionId, connection.id)));
      return row;
    },

    // The new item's consent replaces the old one, which then backs nothing and
    // goes with it (ADR-0008). Only inside a transaction.
    async replaceItem(
      db: Database,
      connectionId: string,
      item: {
        providerItemId: string;
        institutionProviderId: string;
        replacedAt: Date;
        consent: { scopeVersion: string; scopeText: string };
      },
    ): Promise<void> {
      const previous = await requireOwnedConnection(db, connectionId);
      const consentId = await this.createConsent(db, item.consent);
      await db
        .update(bankConnection)
        .set({
          providerItemId: item.providerItemId,
          institutionProviderId: item.institutionProviderId,
          itemReplacedAt: item.replacedAt,
          wideReadAttemptedAt: item.replacedAt,
          rereadSince: null,
          consentId,
        })
        .where(eq(bankConnection.id, connectionId));
      await db
        .delete(bankConnectionConsent)
        .where(eq(bankConnectionConsent.id, previous.consentId));
    },

    // Gives matched accounts and transactions the new item's ids, so the next
    // write finds the rows that are already there. An id another row of the
    // account holds is left to that row.
    async adoptProviderIds(
      db: Database,
      connectionId: string,
      matches: readonly ReconnectedAccountMatch[],
    ): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      const accounts = await db
        .select({ id: bankAccount.id, providerAccountId: bankAccount.providerAccountId })
        .from(bankAccount)
        .where(eq(bankAccount.connectionId, connectionId));
      const accountIds = new Map(
        accounts.map((account) => [account.providerAccountId, account.id]),
      );
      // In the order member_departure_trigger locks them.
      for (const match of [...matches].sort((a, b) => (a.storedKey < b.storedKey ? -1 : 1))) {
        const accountId = accountIds.get(match.storedKey);
        if (!accountId) {
          continue;
        }
        await db
          .update(bankAccount)
          .set({ providerAccountId: match.incomingKey, reconcileFrom: match.reconcileFrom })
          .where(eq(bankAccount.id, accountId));
        const changed = match.transactions.filter((pair) => pair.storedKey !== pair.incomingKey);
        // An id the account held before, coming back: the live row, which has
        // what members chose, takes it from the removed one.
        for (let start = 0; start < changed.length; start += TRANSACTION_UPSERT_CHUNK) {
          await db
            .update(bankTransaction)
            .set({ providerTransactionId: sql`'replaced:' || ${bankTransaction.id}` })
            .where(
              and(
                eq(bankTransaction.accountId, accountId),
                isNotNull(bankTransaction.removedAt),
                inArray(
                  bankTransaction.providerTransactionId,
                  changed
                    .slice(start, start + TRANSACTION_UPSERT_CHUNK)
                    .map((pair) => pair.incomingKey),
                ),
              ),
            );
        }
        for (let start = 0; start < changed.length; start += TRANSACTION_UPSERT_CHUNK) {
          const values = sql.join(
            changed
              .slice(start, start + TRANSACTION_UPSERT_CHUNK)
              .map((pair) => sql`(${pair.storedKey}, ${pair.incomingKey})`),
            sql`, `,
          );
          await db.execute(sql`
            update bank_transaction as target set provider_transaction_id = given.new_id
            from (values ${values}) as given(old_id, new_id)
            where target.account_id = ${accountId}
              and target.provider_transaction_id = given.old_id
              and not exists (
                select 1 from bank_transaction taken
                where taken.account_id = ${accountId}
                  and taken.provider_transaction_id = given.new_id
              )`);
        }
      }
    },

    // Returns how many attempts in a row have now failed (ADR-0012).
    async recordSyncFailure(
      db: Database,
      connectionId: string,
      error: ConnectionSyncFailure,
      readFromItemId: string,
    ): Promise<number> {
      await requireOwnedConnection(db, connectionId);
      const [row] = await db
        .update(bankConnection)
        .set({
          lastSyncError: error,
          consecutiveSyncFailures: sql`${bankConnection.consecutiveSyncFailures} + 1`,
        })
        .where(
          and(
            eq(bankConnection.id, connectionId),
            eq(bankConnection.providerItemId, readFromItemId),
          ),
        )
        .returning({ consecutiveSyncFailures: bankConnection.consecutiveSyncFailures });
      if (!row) {
        throw new ConnectionItemChangedError(connectionId);
      }
      return row.consecutiveSyncFailures;
    },

    async recordWideReadAttempt(
      db: Database,
      connectionId: string,
      attemptedAt: Date,
    ): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      await db
        .update(bankConnection)
        .set({ wideReadAttemptedAt: attemptedAt })
        .where(eq(bankConnection.id, connectionId));
    },

    // Stamped at the start of every attempt, before any provider call, so
    // the daily job's queue (listConnectionsToSync) rotates by who was tried
    // least recently rather than by last_sync_error/last_synced_at, which a
    // repeatedly failing connection never advances (round-robin fix for the
    // starvation regression: ordering by outcome let a connection stuck
    // failing the same way every day sort first forever). A delete racing
    // this write surfaces as ConnectionNotOwnedError and is counted `gone`
    // by the caller, same as any other write in this repository.
    async recordSyncAttempt(db: Database, connectionId: string, attemptedAt: Date): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      await db
        .update(bankConnection)
        .set({ lastSyncAttemptedAt: attemptedAt })
        .where(eq(bankConnection.id, connectionId));
    },

    // Sticky narrowing memory (#84), written when a sync reading the backfill
    // window for at least one account qualifies (sync-status.ts's
    // shouldNarrowFirstSync). It only ever moves later: an old date would
    // otherwise leave a new, very large account failing forever. Nothing
    // clears it, and it is read only for accounts with no rows yet.
    async narrowFirstSync(
      db: Database,
      connectionId: string,
      since: string,
      readFromItemId?: string,
    ): Promise<void> {
      await requireOwnedConnection(db, connectionId);
      await db
        .update(bankConnection)
        .set({ firstSyncSince: since })
        .where(
          and(
            eq(bankConnection.id, connectionId),
            readFromItemId ? eq(bankConnection.providerItemId, readFromItemId) : undefined,
            or(isNull(bankConnection.firstSyncSince), lt(bankConnection.firstSyncSince, since)),
          ),
        );
    },
  };
}

// Postgres caps a statement at 65535 parameters; 500 rows of 11 columns stay
// well under it while keeping a year of one account in a handful of round trips.
const TRANSACTION_UPSERT_CHUNK = 500;

export type SyncUserRepository = ReturnType<typeof createSyncUserRepository>;

export type ConnectionToSync = {
  id: string;
  userId: string;
  institutionName: string;
  providerItemId: string;
  lastSyncedAt: Date | null;
  firstSyncSince: string | null;
  lastSyncError: string | null;
  rereadSince: string | null;
  wideReadAttemptedAt: Date | null;
  itemReplacedAt: Date | null;
  createdAt: Date;
  heldOutOnly?: boolean;
};

// Not scoped: the daily job's work list (ADR-0005). A user whose account
// deletion is pending is never read again (ADR-0008). Ordered only by when a
// connection was last attempted — succeeding or failing, it doesn't matter
// — so every connection rotates round-robin regardless of its last outcome.
// Ordering by last_sync_error/last_synced_at instead let a repeatedly
// failing connection sort first forever, since neither advances on failure.
// Combined with each connection's own abort slice (service.ts), a stuck
// connection costs the rest of the queue at most half a run, not a turn
// that never comes.
// lastSyncError here is this run's snapshot of the connection's *previous*
// attempt, read before this run's own outcome overwrites it: service.ts's
// shouldNarrowFirstSync needs it to tell a lone timed_out from two
// consecutive deadline aborts.
export async function listConnectionsToSync(db: Database): Promise<ConnectionToSync[]> {
  return db
    .select({
      id: bankConnection.id,
      userId: bankConnection.userId,
      institutionName: bankConnection.institutionName,
      providerItemId: bankConnection.providerItemId,
      lastSyncedAt: bankConnection.lastSyncedAt,
      firstSyncSince: bankConnection.firstSyncSince,
      lastSyncError: bankConnection.lastSyncError,
      rereadSince: bankConnection.rereadSince,
      wideReadAttemptedAt: bankConnection.wideReadAttemptedAt,
      itemReplacedAt: bankConnection.itemReplacedAt,
      createdAt: bankConnection.createdAt,
    })
    .from(bankConnection)
    .innerJoin(user, eq(user.id, bankConnection.userId))
    .where(isNull(user.deletionRequestedAt))
    .orderBy(
      sql`${bankConnection.lastSyncAttemptedAt} asc nulls first`,
      asc(bankConnection.createdAt),
    );
}

const countedOrHeldOutIn = (scope: HouseholdScope) =>
  or(
    eq(bankAccount.householdId, scope.householdId),
    eq(bankAccount.heldOutHouseholdId, scope.householdId),
  );

// Household-scoped work list for a manual sync (ADR-0005): every connection,
// whoever owns it, with at least one account counted or held out here. Each is
// then read under its own owner's scope and credentials, exactly as the daily
// job does; nothing here hands one member another member's secret.
export async function listHouseholdConnectionsToSync(
  db: Database,
  scope: HouseholdScope,
): Promise<ConnectionToSync[]> {
  const accountsOfTheConnection = (filter: SQL | undefined) =>
    db
      .select({ id: bankAccount.id })
      .from(bankAccount)
      .where(and(eq(bankAccount.connectionId, bankConnection.id), filter));
  const heldOutOnly = sql<boolean>`${notExists(
    accountsOfTheConnection(eq(bankAccount.householdId, scope.householdId)),
  )}`;
  return db
    .select({
      id: bankConnection.id,
      userId: bankConnection.userId,
      institutionName: bankConnection.institutionName,
      providerItemId: bankConnection.providerItemId,
      lastSyncedAt: bankConnection.lastSyncedAt,
      firstSyncSince: bankConnection.firstSyncSince,
      lastSyncError: bankConnection.lastSyncError,
      rereadSince: bankConnection.rereadSince,
      wideReadAttemptedAt: bankConnection.wideReadAttemptedAt,
      itemReplacedAt: bankConnection.itemReplacedAt,
      createdAt: bankConnection.createdAt,
      heldOutOnly,
    })
    .from(bankConnection)
    .innerJoin(user, eq(user.id, bankConnection.userId))
    .where(
      and(
        isNull(user.deletionRequestedAt),
        exists(accountsOfTheConnection(countedOrHeldOutIn(scope))),
      ),
    )
    .orderBy(
      // Left-out copies go last: they must not spend the budget of what counts.
      asc(heldOutOnly),
      sql`${bankConnection.lastSyncAttemptedAt} asc nulls first`,
      asc(bankConnection.createdAt),
    );
}

export type ManualSyncReservation = { reserved: boolean; used: number };

// The household's daily quota of manual syncs (ADR-0005), keyed by the
// household's own calendar day. No method takes a household id: the scope
// comes from the session at construction.
export function createManualSyncQuotaRepository(scope: HouseholdScope) {
  async function countOn(db: Database, localDay: string): Promise<number> {
    const [row] = await db
      .select({ total: count() })
      .from(manualSyncTrigger)
      .where(
        and(
          eq(manualSyncTrigger.householdId, scope.householdId),
          eq(manualSyncTrigger.localDay, localDay),
        ),
      );
    return row?.total ?? 0;
  }

  return {
    countOn,

    // Counting and inserting under a lock on the household's own row, so two
    // members pressing the button together cannot both read "two used" and
    // both start a third. `no key update` does not block the key-share locks
    // that inserts referencing the household take.
    async reserve(
      db: Database,
      input: { localDay: string; triggeredBy: UserScope; limit: number },
    ): Promise<ManualSyncReservation> {
      return db.transaction(async (tx) => {
        await tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, scope.householdId))
          .for("no key update");
        const used = await countOn(tx, input.localDay);
        if (used >= input.limit) {
          return { reserved: false, used };
        }
        await tx.insert(manualSyncTrigger).values({
          householdId: scope.householdId,
          triggeredByUserId: input.triggeredBy.userId,
          localDay: input.localDay,
        });
        return { reserved: true, used: used + 1 };
      });
    },
  };
}

export type AccountLabel = "individual" | "shared";

const pairOf = (accountId: string, otherId: string): [string, string] =>
  accountId < otherId ? [accountId, otherId] : [otherId, accountId];

export type HouseholdMember = { memberId: string; userId: string; name: string };

export type RelabelAccountInput =
  | {
      accountId: string;
      label: "shared";
      sharedSince: string;
      kind: SharedKind;
      memberIds: readonly string[];
    }
  | { accountId: string; label: "individual" };

export type HouseholdAccount = {
  id: string;
  connectionId: string;
  institutionName: string;
  name: string;
  type: AccountType;
  productType: string | null;
  balanceCentavos: number;
  currency: string;
  label: AccountLabel;
  sharedSince: string | null;
  kind: AccountKind;
  // Who the account belongs to, the connection's owner first.
  people: { userId: string; name: string }[];
  pickedMemberIds: string[];
  heldCopyOwnerIds: string[];
  ratePpm: number | null;
  rateType: RateType | null;
  dueDate: string | null;
  connectedByUserId: string;
  connectedByName: string;
  syncedAt: Date;
  closedAt: Date | null;
  connectionSyncedAt: Date | null;
  providerUpdatedAt: Date | null;
  lastSyncError: string | null;
};

// Household-scoped view of the accounts assigned to the session's household
// (ADR-0001). Relabelling additionally requires the caller to own the
// connection: only the person who connected an account sets its label by hand
// (#12), though it follows the copy that counts (ADR-0005). Both scopes come
// from the same session at construction; no method takes a tenant id.
export function createHouseholdAccountsRepository(scope: HouseholdScope, owner: UserScope) {
  // What the household chose goes with the copy that counts (ADR-0005).
  async function carryChoices(db: Database, fromId: string, toId: string, fromWins: boolean) {
    await db.execute(
      sql`select bank_account_carry_choices(${fromId}, ${toId}, ${scope.householdId}, ${fromWins})`,
    );
  }

  async function leaveOut(db: Database, accountId: string, sameAsAccountId: string) {
    await db
      .update(bankAccount)
      .set({ householdId: null, heldOutHouseholdId: scope.householdId, sameAsAccountId })
      .where(and(eq(bankAccount.id, accountId), eq(bankAccount.householdId, scope.householdId)));
  }

  return {
    // Whoever adds or moves an account here waits for the other to commit
    // before comparing. A departure locks its member row and then accounts, so
    // the member rows come before any account row. Only inside a transaction.
    // The timeout keeps waiters from filling the pool behind a stuck holder.
    async lockAccounts(db: Database): Promise<void> {
      await db.execute(sql`SET LOCAL lock_timeout = '5s'`);
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`household-accounts:${scope.householdId}`}, 0))`,
      );
      await db
        .select({ id: member.id })
        .from(member)
        .where(eq(member.organizationId, scope.householdId))
        .orderBy(asc(member.id))
        .for("key share");
    },

    // Oldest first.
    async listAccountsToCompare(
      db: Database,
      comparison: {
        since: string;
        like?: AccountComparison["like"];
        excludingConnectionId?: string;
        accountIds?: readonly string[];
      },
    ): Promise<ComparableAccount[]> {
      return readStoredAccounts(
        db,
        eq(bankAccount.householdId, scope.householdId),
        [
          comparison.excludingConnectionId
            ? ne(bankAccount.connectionId, comparison.excludingConnectionId)
            : undefined,
          comparison.like ? likeAccounts(comparison.like) : undefined,
          comparison.accountIds ? inArray(bankAccount.id, [...comparison.accountIds]) : undefined,
        ],
        comparison.since,
        (account) => account.id,
      );
    },

    // Open accounts of a kind another connection also brought here. For one
    // connection: its open ones, and the others' it is to be compared with.
    async listComparableAccountIds(db: Database, connectionId?: string): Promise<string[]> {
      const other = alias(bankAccount, "other_account");
      const rows = await db
        .select({ id: bankAccount.id })
        .from(bankAccount)
        .where(
          and(
            eq(bankAccount.householdId, scope.householdId),
            connectionId
              ? or(isNull(bankAccount.closedAt), ne(bankAccount.connectionId, connectionId))
              : isNull(bankAccount.closedAt),
            exists(
              db
                .select({ id: other.id })
                .from(other)
                .where(
                  and(
                    eq(other.householdId, scope.householdId),
                    connectionId
                      ? or(
                          and(eq(other.connectionId, connectionId), isNull(other.closedAt)),
                          eq(bankAccount.connectionId, connectionId),
                        )
                      : isNull(other.closedAt),
                    ne(other.connectionId, bankAccount.connectionId),
                    eq(other.type, bankAccount.type),
                    eq(other.currency, bankAccount.currency),
                  ),
                ),
            ),
          ),
        );
      return rows.map((row) => row.id);
    },

    // `fromWins` when only the one staying was not counting here before this
    // write, so what the other one holds is the household's.
    async holdOut(
      db: Database,
      leaverId: string,
      stayingId: string,
      fromWins: boolean,
    ): Promise<boolean> {
      const here = await db
        .select({ id: bankAccount.id })
        .from(bankAccount)
        .where(
          and(
            inArray(bankAccount.id, [leaverId, stayingId]),
            eq(bankAccount.householdId, scope.householdId),
          ),
        );
      if (here.length !== 2) {
        return false;
      }
      await carryChoices(db, leaverId, stayingId, fromWins);
      await leaveOut(db, leaverId, stayingId);
      return true;
    },

    async takePlace(db: Database, countedId: string, heldId: string): Promise<boolean> {
      const isHeld = and(
        eq(bankAccount.id, heldId),
        eq(bankAccount.heldOutHouseholdId, scope.householdId),
        isNull(bankAccount.householdId),
      );
      const [belongs] = await db
        .select({ id: member.id })
        .from(bankAccount)
        .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
        .innerJoin(
          member,
          and(
            eq(member.userId, bankConnection.userId),
            eq(member.organizationId, scope.householdId),
          ),
        )
        .where(isHeld)
        .for("key share", { of: member });
      const [counted] = await db
        .select({ id: bankAccount.id })
        .from(bankAccount)
        .where(and(eq(bankAccount.id, countedId), eq(bankAccount.householdId, scope.householdId)));
      if (!belongs || !counted) {
        return false;
      }
      const returned = await db
        .update(bankAccount)
        .set({ householdId: scope.householdId, heldOutHouseholdId: null, sameAsAccountId: null })
        .where(isHeld)
        .returning({ id: bankAccount.id });
      // Its owner may have moved it since the checks above.
      if (returned.length === 0) {
        return false;
      }
      await carryChoices(db, countedId, heldId, true);
      await leaveOut(db, countedId, heldId);
      return true;
    },

    async listCopies(db: Database, connectionId: string): Promise<CopyGroup[]> {
      const rows = await selectCopies(db).where(countedOrHeldOutIn(scope));
      return rows
        .filter(({ stored }) => stored.householdId === scope.householdId)
        .map((counted) => ({
          counted: toCopy(counted),
          copies: rows
            .filter(({ stored }) => stored.sameAsAccountId === counted.stored.id)
            .filter(({ stored }) => stored.heldOutHouseholdId === scope.householdId)
            .map(toCopy),
        }))
        .filter(
          ({ counted, copies }) =>
            copies.length > 0 &&
            [counted, ...copies].some((copy) => copy.connectionId === connectionId),
        );
    },

    async dropOutdatedReserveMark(
      db: Database,
      returningId: string,
      countedId: string,
    ): Promise<void> {
      await db.execute(
        sql`select bank_account_drop_outdated_reserve_mark(${returningId}, ${countedId}, ${scope.householdId})`,
      );
    },

    // A counted copy that is shared has the newer word on who it belongs to,
    // so what the returning one had picked here goes before it is carried.
    async dropOutdatedPeople(db: Database, returningId: string, countedId: string): Promise<void> {
      await db.delete(bankAccountPerson).where(
        and(
          eq(bankAccountPerson.accountId, returningId),
          eq(bankAccountPerson.householdId, scope.householdId),
          exists(
            db
              .select({ id: bankAccount.id })
              .from(bankAccount)
              .where(
                and(
                  eq(bankAccount.id, countedId),
                  eq(bankAccount.householdId, scope.householdId),
                  eq(bankAccount.label, "shared"),
                ),
              ),
          ),
        ),
      );
    },

    async takeBackReserveMark(db: Database, heldId: string, countedId: string): Promise<void> {
      await db.execute(
        sql`select bank_account_take_back_reserve_mark(${heldId}, ${countedId}, ${scope.householdId})`,
      );
    },

    async listOtherCopies(
      db: Database,
      accountId: string,
      sameAsAccountId: string,
    ): Promise<string[]> {
      const rows = await db
        .select({ id: bankAccount.id })
        .from(bankAccount)
        .where(
          and(
            eq(bankAccount.heldOutHouseholdId, scope.householdId),
            eq(bankAccount.sameAsAccountId, sameAsAccountId),
            ne(bankAccount.id, accountId),
          ),
        );
      return rows.map((row) => row.id);
    },

    async listSeparatePairs(
      db: Database,
    ): Promise<(accountId: string, otherId: string) => boolean> {
      const rows = await db
        .select({
          first: separateAccountPair.firstAccountId,
          second: separateAccountPair.secondAccountId,
        })
        .from(separateAccountPair)
        .where(eq(separateAccountPair.householdId, scope.householdId));
      const known = new Set(rows.map((row) => `${row.first} ${row.second}`));
      return (accountId, otherId) => known.has(pairOf(accountId, otherId).join(" "));
    },

    // Only accounts in this household or held out of it.
    async declareSeparate(db: Database, accountId: string, otherId: string): Promise<boolean> {
      const [firstAccountId, secondAccountId] = pairOf(accountId, otherId);
      const here = await db
        .select({ id: bankAccount.id })
        .from(bankAccount)
        .where(
          and(
            inArray(bankAccount.id, [firstAccountId, secondAccountId]),
            countedOrHeldOutIn(scope),
          ),
        );
      if (here.length !== 2) {
        return false;
      }
      await db
        .insert(separateAccountPair)
        .values({ householdId: scope.householdId, firstAccountId, secondAccountId })
        .onConflictDoNothing();
      return true;
    },

    async forgetSeparate(db: Database, accountId: string, otherId: string): Promise<boolean> {
      const [firstAccountId, secondAccountId] = pairOf(accountId, otherId);
      const forgotten = await db
        .delete(separateAccountPair)
        .where(
          and(
            eq(separateAccountPair.householdId, scope.householdId),
            eq(separateAccountPair.firstAccountId, firstAccountId),
            eq(separateAccountPair.secondAccountId, secondAccountId),
          ),
        )
        .returning({ householdId: separateAccountPair.householdId });
      return forgotten.length > 0;
    },

    async listSeparateAnswers(db: Database): Promise<[CopyAccount, CopyAccount][]> {
      const answered = await db
        .select({
          first: separateAccountPair.firstAccountId,
          second: separateAccountPair.secondAccountId,
        })
        .from(separateAccountPair)
        .where(eq(separateAccountPair.householdId, scope.householdId))
        .orderBy(asc(separateAccountPair.createdAt), asc(separateAccountPair.firstAccountId));
      if (answered.length === 0) {
        return [];
      }
      const counted = (
        await selectCopies(db).where(
          and(eq(bankAccount.householdId, scope.householdId), isNull(bankAccount.closedAt)),
        )
      ).map(toCopy);
      return answered.flatMap(({ first, second }) => {
        const pair = counted
          .filter((each) => each.id === first || each.id === second)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        const [older, newer] = pair;
        return older && newer ? [[older, newer] satisfies [CopyAccount, CopyAccount]] : [];
      });
    },

    async listMembers(db: Database): Promise<HouseholdMember[]> {
      return db
        .select({ memberId: member.id, userId: member.userId, name: user.name })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(eq(member.organizationId, scope.householdId))
        .orderBy(asc(user.name), asc(member.userId));
    },

    async list(db: Database): Promise<HouseholdAccount[]> {
      const [rows, picked, heldCopies] = await Promise.all([
        db
          .select({
            id: bankAccount.id,
            connectionId: bankAccount.connectionId,
            institutionName: bankConnection.institutionName,
            name: bankAccount.name,
            type: bankAccount.type,
            productType: bankAccount.productType,
            balanceCentavos: bankAccount.balanceCentavos,
            currency: bankAccount.currency,
            label: bankAccount.label,
            sharedSince: bankAccount.sharedSince,
            sharedKind: bankAccount.sharedKind,
            ratePpm: bankAccount.ratePpm,
            rateType: bankAccount.rateType,
            dueDate: bankAccount.dueDate,
            connectedByUserId: bankConnection.userId,
            connectedByName: user.name,
            syncedAt: bankAccount.syncedAt,
            closedAt: bankAccount.closedAt,
            connectionSyncedAt: bankConnection.lastSyncedAt,
            providerUpdatedAt: bankConnection.providerUpdatedAt,
            lastSyncError: bankConnection.lastSyncError,
          })
          .from(bankAccount)
          .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
          .innerJoin(user, eq(user.id, bankConnection.userId))
          .where(eq(bankAccount.householdId, scope.householdId))
          .orderBy(
            sql`${bankAccount.closedAt} is not null`,
            bankConnection.institutionName,
            bankAccount.type,
            bankAccount.name,
          ),
        db
          .select({
            accountId: bankAccountPerson.accountId,
            memberId: member.id,
            userId: member.userId,
            name: user.name,
          })
          .from(bankAccountPerson)
          .innerJoin(
            bankAccount,
            and(
              eq(bankAccount.id, bankAccountPerson.accountId),
              eq(bankAccount.householdId, bankAccountPerson.householdId),
            ),
          )
          .innerJoin(
            member,
            and(
              eq(member.id, bankAccountPerson.memberId),
              eq(member.organizationId, bankAccountPerson.householdId),
            ),
          )
          .innerJoin(user, eq(user.id, member.userId))
          .where(eq(bankAccountPerson.householdId, scope.householdId)),
        db
          .select({
            accountId: bankAccount.sameAsAccountId,
            userId: member.userId,
            name: user.name,
          })
          .from(bankAccount)
          .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
          .innerJoin(
            member,
            and(
              eq(member.userId, bankConnection.userId),
              eq(member.organizationId, bankAccount.heldOutHouseholdId),
            ),
          )
          .innerJoin(user, eq(user.id, member.userId))
          .where(eq(bankAccount.heldOutHouseholdId, scope.householdId)),
      ]);

      return rows.map(({ sharedKind, ...account }) => {
        const own = picked.filter((person) => person.accountId === account.id);
        const copies = heldCopies.filter((copy) => copy.accountId === account.id);
        const names = new Map(
          [...own, ...copies].map((person) => [person.userId, person.name] as const),
        ).set(account.connectedByUserId, account.connectedByName);
        const kind = accountKind(account.label, sharedKind);
        const nameOf = (userId: string) => names.get(userId) ?? "";
        const [ownerId, ...others] = resolveAccountPeople({
          kind,
          ownerId: account.connectedByUserId,
          pickedIds: own.map((person) => person.userId),
          copyOwnerIds: copies.map((copy) => copy.userId),
        });
        others.sort((a, b) => nameOf(a).localeCompare(nameOf(b), "pt-BR") || a.localeCompare(b));
        return {
          ...account,
          kind,
          people: [ownerId, ...others].map((userId) => ({
            userId,
            name: nameOf(userId),
          })),
          pickedMemberIds: kind === "individual" ? [] : own.map((person) => person.memberId),
          heldCopyOwnerIds: copies.map((copy) => copy.userId),
        };
      });
    },

    // Only inside a transaction, after lockAccounts: the member rows of the
    // picked people must be locked before the account row.
    async relabel(
      db: Database,
      input: RelabelAccountInput,
    ): Promise<"ok" | "not_found" | "not_member"> {
      const picked = input.label === "shared" ? [...new Set(input.memberIds)] : [];
      const members = picked.length === 0 ? [] : await this.listMembers(db);
      const userIdByMemberId = new Map(members.map((each) => [each.memberId, each.userId]));
      if (picked.some((memberId) => !userIdByMemberId.has(memberId))) {
        return "not_member";
      }

      const ownedConnections = db
        .select({ id: bankConnection.id })
        .from(bankConnection)
        .where(eq(bankConnection.userId, owner.userId));
      const updated = await db
        .update(bankAccount)
        .set({
          label: input.label,
          sharedSince: input.label === "shared" ? input.sharedSince : null,
          sharedKind: input.label === "shared" ? input.kind : null,
        })
        .where(
          and(
            eq(bankAccount.id, input.accountId),
            eq(bankAccount.householdId, scope.householdId),
            inArray(bankAccount.connectionId, ownedConnections),
          ),
        )
        .returning({ id: bankAccount.id });
      if (updated.length === 0) {
        return "not_found";
      }

      // An individual account has nobody to keep in any household it has been
      // in. Otherwise only what this household picked is replaced, and whoever
      // holds a copy left out stays: the dialog cannot untick, or send, them.
      const holdsACopyHere = db
        .select({ id: member.id })
        .from(member)
        .innerJoin(bankConnection, eq(bankConnection.userId, member.userId))
        .innerJoin(bankAccount, eq(bankAccount.connectionId, bankConnection.id))
        .where(
          and(
            eq(member.organizationId, scope.householdId),
            eq(bankAccount.heldOutHouseholdId, scope.householdId),
            eq(bankAccount.sameAsAccountId, input.accountId),
          ),
        );
      await db
        .delete(bankAccountPerson)
        .where(
          and(
            eq(bankAccountPerson.accountId, input.accountId),
            input.label === "shared"
              ? and(
                  eq(bankAccountPerson.householdId, scope.householdId),
                  notInArray(bankAccountPerson.memberId, holdsACopyHere),
                )
              : undefined,
          ),
        );
      const others = picked.filter((memberId) => userIdByMemberId.get(memberId) !== owner.userId);
      if (others.length > 0) {
        await db
          .insert(bankAccountPerson)
          .values(
            others.map((memberId) => ({
              accountId: input.accountId,
              householdId: scope.householdId,
              memberId,
            })),
          )
          .onConflictDoNothing();
      }
      return "ok";
    },
  };
}

export type HouseholdAccountsRepository = ReturnType<typeof createHouseholdAccountsRepository>;

// Not scoped: housekeeping for the daily cron. Attempts older than the
// rate-limit window count for nothing, so they go; a consent that never
// backed a connection belongs to no connection's lifetime, so it goes once it
// is too old to be used (CONSENT_MAX_AGE_MS).
export async function pruneOldAuthAttempts(db: Database, olderThan: Date): Promise<number> {
  const deleted = await db
    .delete(providerAuthAttempt)
    .where(lt(providerAuthAttempt.attemptedAt, olderThan))
    .returning({ id: providerAuthAttempt.id });
  return deleted.length;
}

// Not scoped: housekeeping for the daily cron. A trigger only ever counts on
// its own household day, so once that day is over everywhere it says nothing.
export async function pruneOldManualSyncTriggers(db: Database, olderThan: Date): Promise<number> {
  const deleted = await db
    .delete(manualSyncTrigger)
    .where(lt(manualSyncTrigger.triggeredAt, olderThan))
    .returning({ id: manualSyncTrigger.id });
  return deleted.length;
}

export async function pruneOrphanConsents(db: Database, olderThan: Date): Promise<number> {
  const deleted = await db
    .delete(bankConnectionConsent)
    .where(
      and(
        lt(bankConnectionConsent.acceptedAt, olderThan),
        notExists(
          db
            .select({ id: bankConnection.id })
            .from(bankConnection)
            .where(eq(bankConnection.consentId, bankConnectionConsent.id)),
        ),
      ),
    )
    .returning({ id: bankConnectionConsent.id });
  return deleted.length;
}

export type HouseholdMemberName = { userId: string; name: string };

// Members with no account in this household, counted or held out: one that is
// unassigned or sits in another household does not count. A member who asked
// to leave Feudo can no longer connect one.
export async function listMembersWithoutAccounts(
  scope: HouseholdScope,
  db: DatabaseOrTransaction,
): Promise<HouseholdMemberName[]> {
  return db
    .select({ userId: member.userId, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(member.organizationId, scope.householdId),
        isNull(user.deletionRequestedAt),
        notExists(
          db
            .select({ id: bankAccount.id })
            .from(bankAccount)
            .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
            .where(and(countedOrHeldOutIn(scope), eq(bankConnection.userId, member.userId))),
        ),
      ),
    )
    .orderBy(asc(user.name), asc(member.userId));
}

export type HouseholdAccountOwner = {
  userId: string;
  name: string;
  termsVersion: string;
  deletionPending: boolean;
};

// Closed accounts count: the ledger still reads their transactions.
export async function listAccountOwners(
  scope: HouseholdScope,
  db: DatabaseOrTransaction,
): Promise<HouseholdAccountOwner[]> {
  const rows = await db
    .selectDistinct({
      userId: user.id,
      name: user.name,
      termsVersion: user.termsVersion,
      deletionRequestedAt: user.deletionRequestedAt,
    })
    .from(bankAccount)
    .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
    .innerJoin(user, eq(user.id, bankConnection.userId))
    .where(eq(bankAccount.householdId, scope.householdId))
    .orderBy(asc(user.name), asc(user.id));
  return rows.map(({ deletionRequestedAt, ...owner }) => ({
    ...owner,
    deletionPending: deletionRequestedAt !== null,
  }));
}
