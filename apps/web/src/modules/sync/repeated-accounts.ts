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
  lockMembershipScope,
  type HouseholdScope,
  type HouseholdSession,
} from "@/modules/households";
import type { Database, DatabaseOrTransaction } from "@/platform/db/client";

import {
  createHouseholdAccountsRepository,
  createSyncUserRepository,
  type AccountToMove,
  type ComparableAccount,
  type SyncUserRepository,
} from "./repository";
import { scopeForUser, userScope } from "./scope";
import { transactionsSince } from "./transactions-window";
import type { AccountPairFormInput } from "./validation";

// `isOwn`: of a connection of the person this is said to.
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

type ConnectionOwner = { id: string; userId: string };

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

// The user confirmed that accounts of theirs which only look alike are others.
export async function declareOwnSeparate(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: ConnectionOwner,
  { possible }: OwnRepeats,
): Promise<void> {
  const householdId = await repository.findDefaultHouseholdId(db, connection.id);
  const destination = householdId
    ? await lockMembershipScope(db, connection.userId, householdId)
    : null;
  if (!destination) {
    return;
  }
  const household = createHouseholdAccountsRepository(destination, scopeForUser(connection.userId));
  const accountIds = await repository.listAccountIdsByProvider(db, connection.id);
  for (const { holder, providerAccountId } of possible) {
    const accountId = accountIds.get(providerAccountId);
    if (accountId) {
      await household.declareSeparate(db, accountId, holder.account.key);
    }
  }
}

// Taken before any account row is written: a holder of the lock may need the
// rows of a connection that waits for it. In one order, so that two writes
// reaching the same households never wait for each other. Only inside a
// transaction that locked the connection.
export async function lockComparisons(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: ConnectionOwner,
): Promise<void> {
  await lockHouseholdAccounts(
    db,
    connection.userId,
    await repository.listHouseholdIdsToCompare(db, connection.id),
  );
}

async function lockHouseholdAccounts(
  db: DatabaseOrTransaction,
  userId: string,
  householdIds: readonly string[],
): Promise<void> {
  for (const householdId of [...new Set(householdIds)].sort()) {
    const household = await lockMembershipScope(db, userId, householdId);
    if (household) {
      await createHouseholdAccountsRepository(household, scopeForUser(userId)).lockAccounts(db);
    }
  }
}

// Which accounts of the destination an account about to be moved there repeats,
// an open one first. Locks the household it leaves too: a copy may be being
// held out there for it.
export async function findRepeatsThere(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  destination: HouseholdScope,
  moving: { id: string; userId: string; account: AccountToMove },
  now: Date,
): Promise<ComparableAccount[]> {
  const { id, userId, account } = moving;
  await lockHouseholdAccounts(db, userId, [
    destination.householdId,
    ...(account.householdId ? [account.householdId] : []),
  ]);
  const household = createHouseholdAccountsRepository(destination, scopeForUser(userId));
  const comparison = { like: [account], since: transactionsSince(now, null) };
  const [own] = await repository.listAccountsToCompare(db, { ...comparison, accountId: id });
  if (!own) {
    return [];
  }
  const there = await household.listAccountsToCompare(db, {
    ...comparison,
    excludingConnectionId: account.connectionId,
  });
  const apart = await household.listSeparatePairs(db);
  return there
    .filter((each) =>
      findSameAccounts([each.account], [own.account], apart).some(
        (pair) => pair.evidence === "proven",
      ),
    )
    .sort((a, b) => Number(a.account.closed) - Number(b.account.closed));
}

export type SettledAccounts = HouseholdOverlap & { heldIds: ReadonlySet<string> };

// Leaves out of a household the accounts of one connection that another
// connection already brought there, after a read of it was written. `known`
// holds the provider ids the connection had before that read. Between two
// accounts already counted the newer one leaves, and only when it is of the
// connection being written: its own sync does it otherwise, so no write ever
// takes the rows of a connection it did not lock. Only inside a transaction,
// after lockComparisons.
export async function settleRepeatedAccounts(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: ConnectionOwner,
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
    const accountIds = await household.listComparableAccountIds(db, connection.id);
    if (accountIds.length === 0) {
      continue;
    }
    const present = await household.listAccountsToCompare(db, {
      since: transactionsSince(now, null),
      accountIds,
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

export type RepeatedAccount = LookAlikeAccount & { accountId: string };

// `newer` is the one that leaves if they are the same account.
export type RepeatedPair = { older: RepeatedAccount; newer: RepeatedAccount };

const describeTo = (viewerId: string, each: ComparableAccount): RepeatedAccount => ({
  accountId: each.account.key,
  accountName: each.account.name,
  institutionName: each.institutionName,
  personName: each.connectedByName,
  isOwn: each.connectedByUserId === viewerId,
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
      return { older: describeTo(viewer.userId, older), newer: describeTo(viewer.userId, newer) };
    }),
  );
}

export type MergeAccountsOutcome =
  { status: "ok"; held: RepeatedAccount } | SimpleOutcome<"not_found" | "failed">;

// Any member may answer, for either person's account: nothing is erased, and
// only a pair the comparison itself found can be answered, so this is not a way
// to take someone's account out of the household.
export async function mergeRepeatedAccounts(
  input: AccountPairFormInput,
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
  input: AccountPairFormInput,
  session: HouseholdSession,
  db: Database,
  now: Date = new Date(),
): Promise<SeparateAccountsOutcome> {
  const answered = [input.accountId, input.otherAccountId];
  try {
    return await db.transaction(async (tx): Promise<SeparateAccountsOutcome> => {
      const destination = await lockMembershipScope(tx, session.userId, session.householdId);
      if (!destination) {
        return { status: "not_found" };
      }
      const household = createHouseholdAccountsRepository(destination, userScope(session));
      await household.lockAccounts(tx);
      const asked = (await listRepeatedPairs(destination, session, tx, now)).some(
        ({ older, newer }) =>
          answered.includes(older.accountId) && answered.includes(newer.accountId),
      );
      return {
        status:
          asked && (await household.declareSeparate(tx, input.accountId, input.otherAccountId))
            ? "ok"
            : "not_found",
      };
    });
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
      const found = await repository.findHeldOut(tx, accountId);
      const destination = found
        ? await lockMembershipScope(tx, session.userId, found.householdId)
        : null;
      if (!destination || !(await repository.lockAccountToMove(tx, accountId))) {
        return { status: "not_found" };
      }
      const household = createHouseholdAccountsRepository(destination, userScope(session));
      await household.lockAccounts(tx);
      const held = await repository.findHeldOut(tx, accountId);
      if (held?.householdId !== destination.householdId) {
        return { status: "not_found" };
      }
      if (held.sameAsAccountId) {
        // From the other copies too: one of them may take the counted one's place.
        for (const otherId of [
          held.sameAsAccountId,
          ...(await household.listOtherCopies(tx, accountId, held.sameAsAccountId)),
        ]) {
          await household.declareSeparate(tx, accountId, otherId);
        }
      }
      const accountName = await repository.returnHeldOut(tx, accountId, destination);
      return accountName === null ? { status: "not_found" } : { status: "ok", accountName };
    });
  } catch (error) {
    console.warn(`sync: counting a held out account failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
