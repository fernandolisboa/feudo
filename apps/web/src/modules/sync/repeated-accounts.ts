import {
  findSameAccounts,
  type ReconnectedAccount,
  type SameAccountEvidence,
  type SameAccountPair,
} from "@feudo/core";

import { errorName } from "@/lib/error-name";
import type { SimpleOutcome } from "@/lib/outcome";
import type { CurrentSession } from "@/modules/auth";
import {
  householdScope,
  lockMembershipScope,
  type HouseholdScope,
  type HouseholdSession,
} from "@/modules/households";
import type { Database, DatabaseOrTransaction } from "@/platform/db/client";

import {
  createHouseholdAccountsRepository,
  createSyncUserRepository,
  type ComparableAccount,
  type SyncUserRepository,
} from "./repository";
import { scopeForUser, userScope } from "./scope";
import { transactionsSince } from "./transactions-window";

// `isOwn`: the other copy is of another connection of the same person.
export type LookAlikeAccount = {
  accountName: string;
  institutionName: string;
  personName: string;
  isOwn: boolean;
};

// An account left out of a household another connection already brought it to.
export type HeldAccount = LookAlikeAccount & { holderClosed: boolean };

// The accounts of a connection the household already had: proven by their
// transactions and held out, or only alike and let in.
export type HouseholdOverlap = { heldOut: HeldAccount[]; lookAlikes: LookAlikeAccount[] };

type Pair = { holder: ComparableAccount; account: ComparableAccount };

type Apart = (accountId: string, otherId: string) => boolean;

function pairsBetween(
  stored: readonly ComparableAccount[],
  incoming: readonly ComparableAccount[],
  apart: Apart,
): (Pair & { evidence: SameAccountEvidence })[] {
  return findSameAccounts(
    stored.map((each) => each.account),
    incoming.map((each) => each.account),
    apart,
  ).flatMap(({ storedKey, incomingKey, evidence }) => {
    const holder = stored.find((each) => each.account.key === storedKey);
    const account = incoming.find((each) => each.account.key === incomingKey);
    return holder && account ? [{ holder, account, evidence }] : [];
  });
}

type OwnRepeat = { holder: ComparableAccount; providerAccountId: string; accountName: string };

export type OwnRepeats = Record<SameAccountEvidence, OwnRepeat[]>;

// Which accounts of an item being added the user already has, in any household.
export async function findOwnRepeats(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  incoming: readonly ReconnectedAccount[],
  now: Date,
): Promise<OwnRepeats> {
  if (incoming.length === 0) {
    return { proven: [], possible: [] };
  }
  const own = await repository.listAccountsToCompare(db, {
    like: incoming,
    since: transactionsSince(now, null),
  });
  const pairs = findSameAccounts(
    own.map((each) => each.account),
    incoming,
  );
  const repeatOf = ({ storedKey, incomingKey }: SameAccountPair): OwnRepeat[] => {
    const holder = own.find((each) => each.account.key === storedKey);
    const account = incoming.find((each) => each.key === incomingKey);
    return holder && account
      ? [{ holder, providerAccountId: account.key, accountName: account.name }]
      : [];
  };
  return {
    proven: pairs.filter((pair) => pair.evidence === "proven").flatMap(repeatOf),
    possible: pairs.filter((pair) => pair.evidence === "possible").flatMap(repeatOf),
  };
}

// What the user answered about their own accounts when adding: the proven ones
// stay out wherever the first copy is, the ones only alike are other accounts.
export async function applyOwnAnswer(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: { id: string; userId: string },
  repeats: OwnRepeats,
): Promise<HeldAccount[]> {
  const householdId = await repository.findDefaultHouseholdId(db, connection.id);
  const destination = householdId
    ? await lockMembershipScope(db, connection.userId, householdId)
    : null;
  if (!destination) {
    return [];
  }
  const household = createHouseholdAccountsRepository(destination, scopeForUser(connection.userId));
  const accountIds = await repository.listAccountIdsByProvider(db, connection.id);
  const held: HeldAccount[] = [];
  for (const { holder, providerAccountId, accountName } of repeats.proven) {
    const accountId = accountIds.get(providerAccountId);
    if (
      accountId &&
      (await household.holdOut(db, accountId, holder.sameAsAccountId ?? holder.account.key))
    ) {
      held.push({
        accountName,
        institutionName: holder.institutionName,
        personName: holder.connectedByName,
        isOwn: true,
        holderClosed: holder.account.closed,
      });
    }
  }
  if (repeats.proven.length === 0) {
    for (const { holder, providerAccountId } of repeats.possible) {
      const accountId = accountIds.get(providerAccountId);
      if (accountId) {
        await household.declareSeparate(db, accountId, holder.account.key);
      }
    }
  }
  return held;
}

export type SettledAccounts = HouseholdOverlap & { heldIds: ReadonlySet<string> };

// Leaves out of a household the accounts of one connection that another
// connection already brought there, after a read of it was written. `known`
// holds the provider ids the connection had before that read. Between two
// accounts already counted the newer one leaves, and only when it is of the
// connection being written: its own sync does it otherwise, so no write ever
// takes the rows of a connection it did not lock. Only inside a transaction.
export async function settleRepeatedAccounts(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: { id: string; userId: string },
  known: ReadonlySet<string>,
  now: Date,
): Promise<SettledAccounts> {
  const heldOut: HeldAccount[] = [];
  const lookAlikes: LookAlikeAccount[] = [];
  const heldIds = new Set<string>();
  for (const householdId of await repository.listAccountHouseholdIds(db, connection.id)) {
    const destination = await lockMembershipScope(db, connection.userId, householdId);
    if (!destination) {
      continue;
    }
    const household = createHouseholdAccountsRepository(
      destination,
      scopeForUser(connection.userId),
    );
    await household.lockAccounts(db);
    const present = await household.listAccountsToCompare(db, {
      since: transactionsSince(now, null),
    });
    const isMine = (each: ComparableAccount) => each.connectionId === connection.id;
    const isNew = (each: ComparableAccount) => !known.has(each.providerAccountId);
    const pairs = pairsBetween(
      present.filter((each) => !isMine(each)),
      present.filter((each) => isMine(each) && !each.account.closed),
      await household.listSeparatePairs(db),
    );
    for (const { holder, account, evidence } of pairs) {
      const named = {
        accountName: account.account.name,
        institutionName: holder.institutionName,
        personName: holder.connectedByName,
        isOwn: holder.connectedByUserId === connection.userId,
      };
      if (evidence === "possible") {
        if (isNew(account)) {
          lookAlikes.push(named);
        }
        continue;
      }
      const leaves =
        isNew(account) ||
        (!holder.account.closed && present.indexOf(holder) < present.indexOf(account));
      if (leaves && (await household.holdOut(db, account.account.key, holder.account.key))) {
        heldOut.push({ ...named, holderClosed: holder.account.closed });
        heldIds.add(account.providerAccountId);
      }
    }
  }
  return { heldOut, lookAlikes, heldIds };
}

export type RepeatedAccount = {
  accountId: string;
  accountName: string;
  institutionName: string;
  personName: string;
};

// `newer` is the one that leaves if they are the same account.
export type RepeatedPair = { older: RepeatedAccount; newer: RepeatedAccount };

const describe = (each: ComparableAccount): RepeatedAccount => ({
  accountId: each.account.key,
  accountName: each.account.name,
  institutionName: each.institutionName,
  personName: each.connectedByName,
});

// Every pair of open accounts the household counts that may be one account
// connected twice, for a member to answer.
export async function listRepeatedPairs(
  household: HouseholdScope,
  viewer: HouseholdSession,
  db: DatabaseOrTransaction,
  now: Date,
): Promise<RepeatedPair[]> {
  const repository = createHouseholdAccountsRepository(household, userScope(viewer));
  const accountIds = await repository.listComparableAccountIds(db);
  if (accountIds.length === 0) {
    return [];
  }
  const present = await repository.listAccountsToCompare(db, {
    since: transactionsSince(now, null),
    accountIds,
  });
  const apart = await repository.listSeparatePairs(db);
  const connectionIds = [...new Set(present.map((each) => each.connectionId))];
  return connectionIds.flatMap((connectionId, index) =>
    pairsBetween(
      present.filter((each) => connectionIds.indexOf(each.connectionId) < index),
      present.filter((each) => each.connectionId === connectionId),
      apart,
    ).map(({ holder, account }) => {
      const [older, newer] =
        present.indexOf(holder) < present.indexOf(account) ? [holder, account] : [account, holder];
      return { older: describe(older), newer: describe(newer) };
    }),
  );
}

export type PairInput = { accountId: string; otherAccountId: string };

export type MergeAccountsOutcome =
  { status: "ok"; held: RepeatedAccount } | SimpleOutcome<"not_found" | "failed">;

// Any member may answer, for either person's account: nothing is erased, and
// only a pair the comparison itself found can be answered, so this is not a way
// to take someone's account out of the household.
export async function mergeRepeatedAccounts(
  input: PairInput,
  session: HouseholdSession,
  db: Database,
  now: Date = new Date(),
): Promise<MergeAccountsOutcome> {
  const accountIds = [input.accountId, input.otherAccountId];
  try {
    return await db.transaction(async (tx): Promise<MergeAccountsOutcome> => {
      const destination = await lockMembershipScope(tx, session.userId, session.householdId);
      if (!destination) {
        return { status: "not_found" };
      }
      const household = createHouseholdAccountsRepository(destination, userScope(session));
      const newest = (await household.listAccountIdsOldestFirst(tx, accountIds)).at(-1);
      if (!newest || !(await household.lockConnectionOfAccount(tx, newest))) {
        return { status: "not_found" };
      }
      await household.lockAccounts(tx);
      const pair = (await listRepeatedPairs(destination, session, tx, now)).find(
        ({ older, newer }) =>
          newer.accountId === newest &&
          accountIds.includes(older.accountId) &&
          older.accountId !== newest,
      );
      if (!pair || !(await household.holdOut(tx, newest, pair.older.accountId))) {
        return { status: "not_found" };
      }
      return { status: "ok", held: pair.newer };
    });
  } catch (error) {
    console.warn(`sync: holding out a repeated account failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export type SeparateAccountsOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

export async function separateAccounts(
  input: PairInput,
  session: HouseholdSession,
  db: Database,
): Promise<SeparateAccountsOutcome> {
  try {
    const declared = await createHouseholdAccountsRepository(
      householdScope(session),
      userScope(session),
    ).declareSeparate(db, input.accountId, input.otherAccountId);
    return { status: declared ? "ok" : "not_found" };
  } catch (error) {
    console.warn(`sync: declaring accounts separate failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export type CountHeldAccountOutcome =
  { status: "ok"; accountName: string } | SimpleOutcome<"not_found" | "failed">;

// The way out of a wrong match, for the owner of the account left out: it is
// another account, so it goes back to the household and stays.
export async function countHeldAccount(
  accountId: string,
  session: CurrentSession,
  db: Database,
): Promise<CountHeldAccountOutcome> {
  const repository = createSyncUserRepository(userScope(session));
  try {
    return await db.transaction(async (tx): Promise<CountHeldAccountOutcome> => {
      const householdId = await repository.findHeldOutHouseholdId(tx, accountId);
      const destination = householdId
        ? await lockMembershipScope(tx, session.userId, householdId)
        : null;
      const held = destination ? await repository.lockHeldOutAccount(tx, accountId) : undefined;
      if (!destination || held?.householdId !== destination.householdId) {
        return { status: "not_found" };
      }
      const household = createHouseholdAccountsRepository(destination, userScope(session));
      if (held.sameAsAccountId) {
        await household.declareSeparate(tx, accountId, held.sameAsAccountId);
      }
      const accountName = await repository.returnHeldOut(tx, accountId, destination);
      return accountName === null ? { status: "not_found" } : { status: "ok", accountName };
    });
  } catch (error) {
    console.warn(`sync: counting a held out account failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
