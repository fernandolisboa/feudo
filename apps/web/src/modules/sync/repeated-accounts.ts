import {
  findSameAccounts,
  pickCountedCopy,
  type ReconnectedAccount,
  type SameAccountEvidence,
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
  type CopyAccount,
  type HouseholdAccountsRepository,
  type SyncUserRepository,
} from "./repository";
import { staleBefore } from "./freshness";
import { scopeForUser, userScope } from "./scope";
import { transactionsSince } from "./transactions-window";
import type { AccountPairFormInput } from "./validation";

// `isOwn`: of a connection of the person this is said to.
export type OverlapAccount = {
  accountName: string;
  institutionName: string;
  personName: string;
  isOwn: boolean;
};

// The accounts of a connection the household already had: the ones proven the
// same and left out, the ones that took a closed or out-of-date copy's place,
// and the ones only alike, which count.
export type HouseholdOverlap = {
  heldOut: OverlapAccount[];
  tookOver: OverlapAccount[];
  lookAlikes: OverlapAccount[];
};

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

type OwnRepeat = { holder: ComparableAccount; accountName: string };

// Which accounts of an item being added the user already has, in any
// household. One that only looks alike does not stop it.
export async function findOwnRepeats(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  incoming: readonly ReconnectedAccount[],
  now: Date,
): Promise<OwnRepeat[]> {
  if (incoming.length === 0) {
    return [];
  }
  const own = await repository.listAccountsToCompare(db, {
    like: incoming,
    since: transactionsSince(now, null),
  });
  return findSameAccounts(
    own.map((each) => each.account),
    incoming,
  )
    .filter((pair) => pair.evidence === "proven")
    .flatMap(({ storedKey, incomingKey }) => {
      const holder = own.find((each) => each.account.key === storedKey);
      const account = incoming.find((each) => each.key === incomingKey);
      return holder && account ? [{ holder, accountName: account.name }] : [];
    });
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

// Which accounts of the destination an account about to be moved there
// repeats, the one that counts among them first. Locks the household it leaves,
// or that holds it out, too: a copy may be taking a place there.
export async function findRepeatsThere(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  destination: HouseholdScope,
  moving: { id: string; userId: string; account: AccountToMove },
  now: Date,
): Promise<{ repeated: ComparableAccount[]; takesPlace: boolean }> {
  const { id, userId, account } = moving;
  await lockHouseholdAccounts(
    db,
    userId,
    [destination.householdId, account.householdId, account.heldOutHouseholdId].filter(
      (householdId) => householdId !== null,
    ),
  );
  const household = createHouseholdAccountsRepository(destination, scopeForUser(userId));
  const comparison = { like: [account], since: transactionsSince(now, null) };
  const [own] = await repository.listAccountsToCompare(db, { ...comparison, accountId: id });
  if (!own) {
    return { repeated: [], takesPlace: false };
  }
  const there = await household.listAccountsToCompare(db, {
    ...comparison,
    excludingConnectionId: account.connectionId,
  });
  const apart = await household.listSeparatePairs(db);
  const repeated = there.filter((each) =>
    findSameAccounts([each.account], [own.account], apart).some(
      (pair) => pair.evidence === "proven",
    ),
  );
  const before = staleBefore(now);
  const holder = pickCountedCopy(repeated, before);
  return {
    repeated: holder ? [holder, ...repeated.filter((each) => each !== holder)] : [],
    takesPlace:
      repeated.every((each) => each.closed || each.asOf < before) &&
      pickCountedCopy([own, ...repeated], before)?.id === id,
  };
}

async function electCountedCopies(
  household: HouseholdAccountsRepository,
  db: DatabaseOrTransaction,
  connectionId: string,
  before: Date,
): Promise<{ counted: CopyAccount; winner: CopyAccount }[]> {
  const swaps = [];
  for (const { counted, copies } of await household.listCopies(db, connectionId)) {
    const winner = pickCountedCopy([counted, ...copies], before);
    if (winner && winner.id !== counted.id) {
      if (await household.takePlace(db, counted.id, winner.id)) {
        swaps.push({ counted, winner });
      }
    }
  }
  return swaps;
}

export type SettledAccounts = HouseholdOverlap & { heldIds: ReadonlySet<string> };

// Leaves every household the connection reaches counting one copy of each
// account, after a read of it was written and marked. `known` holds the
// provider ids the connection had before that read. Only inside a transaction,
// after lockComparisons.
export async function settleRepeatedAccounts(
  repository: SyncUserRepository,
  db: DatabaseOrTransaction,
  connection: ConnectionOwner,
  known: ReadonlySet<string>,
  now: Date,
): Promise<SettledAccounts> {
  const before = staleBefore(now);
  const heldOut = new Map<string, OverlapAccount>();
  const tookOver = new Map<string, OverlapAccount>();
  const lookAlikes: OverlapAccount[] = [];
  const isMine = (each: CopyAccount) => each.connectionId === connection.id;
  const isNew = (each: CopyAccount) => isMine(each) && !known.has(each.providerAccountId);
  const describe = (mine: CopyAccount, other: CopyAccount): OverlapAccount => ({
    accountName: mine.name,
    institutionName: other.institutionName,
    personName: other.connectedByName,
    isOwn: other.connectedByUserId === connection.userId,
  });
  for (const householdId of await repository.listHouseholdIdsToCompare(db, connection.id)) {
    const destination = await lockMembershipScope(db, connection.userId, householdId);
    if (!destination) {
      continue;
    }
    const household = createHouseholdAccountsRepository(
      destination,
      scopeForUser(connection.userId),
    );
    const elect = async () => {
      for (const swap of await electCountedCopies(household, db, connection.id, before)) {
        const { counted, winner } = swap;
        if (isMine(winner)) {
          tookOver.set(winner.providerAccountId, describe(winner, counted));
        } else if (isMine(counted) && tookOver.delete(counted.providerAccountId)) {
          heldOut.set(counted.providerAccountId, describe(counted, winner));
        }
      }
    };
    await elect();
    const present = await household.listAccountsToCompare(db, {
      since: transactionsSince(now, null),
      accountIds: await household.listComparableAccountIds(db, connection.id),
    });
    const pairs = pairsBetween(
      present.filter((each) => !isMine(each)),
      present.filter((each) => isMine(each) && !each.closed),
      await household.listSeparatePairs(db),
    );
    for (const { holder, account, evidence } of pairs) {
      if (evidence === "possible") {
        if (isNew(account)) {
          lookAlikes.push(describe(account, holder));
        }
        continue;
      }
      const stays = pickCountedCopy([holder, account], before) ?? holder;
      const leaver = stays === account ? holder : account;
      if (!(await household.holdOut(db, leaver.id, stays.id, isNew(stays)))) {
        continue;
      }
      if (leaver === account) {
        tookOver.delete(account.providerAccountId);
        heldOut.set(account.providerAccountId, describe(account, holder));
      } else if (holder.closed || holder.asOf < before) {
        tookOver.set(account.providerAccountId, describe(account, holder));
      }
    }
    // A comparison can join two groups of copies.
    await elect();
  }
  return {
    heldOut: [...heldOut.values()],
    tookOver: [...tookOver.values()],
    lookAlikes,
    heldIds: new Set(heldOut.keys()),
  };
}

export type RepeatedAccount = OverlapAccount &
  Pick<CopyAccount, "type" | "balanceCentavos" | "currency" | "dueDate"> & { accountId: string };

export type RepeatedPair = { older: RepeatedAccount; newer: RepeatedAccount };

const describeTo = (viewerId: string, each: CopyAccount): RepeatedAccount => ({
  accountId: each.id,
  accountName: each.name,
  institutionName: each.institutionName,
  personName: each.connectedByName,
  isOwn: each.connectedByUserId === viewerId,
  type: each.type,
  balanceCentavos: each.balanceCentavos,
  currency: each.currency,
  dueDate: each.dueDate,
});

const describePair = (viewerId: string, older: CopyAccount, newer: CopyAccount): RepeatedPair => ({
  older: describeTo(viewerId, older),
  newer: describeTo(viewerId, newer),
});

// Oldest first, as listAccountsToCompare reads them.
async function findRepeatedPairs(
  repository: HouseholdAccountsRepository,
  db: DatabaseOrTransaction,
  now: Date,
): Promise<[ComparableAccount, ComparableAccount][]> {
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
    ).map(({ holder, account }): [ComparableAccount, ComparableAccount] =>
      present.indexOf(holder) < present.indexOf(account) ? [holder, account] : [account, holder],
    ),
  );
}

// Every pair of open accounts the household counts that may be one account
// connected twice, for a member to answer.
export async function listRepeatedPairs(
  household: HouseholdScope,
  viewer: HouseholdSession,
  db: DatabaseOrTransaction,
  now: Date,
): Promise<RepeatedPair[]> {
  const repository = createHouseholdAccountsRepository(household, userScope(viewer));
  return (await findRepeatedPairs(repository, db, now)).map(([older, newer]) =>
    describePair(viewer.userId, older, newer),
  );
}

export async function listSeparateAnswers(
  household: HouseholdScope,
  viewer: HouseholdSession,
  db: DatabaseOrTransaction,
): Promise<RepeatedPair[]> {
  const repository = createHouseholdAccountsRepository(household, userScope(viewer));
  return (await repository.listSeparateAnswers(db)).map(([older, newer]) =>
    describePair(viewer.userId, older, newer),
  );
}

// An answer of any member of the household, one at a time with the writes that
// compare its accounts.
async function answering<Outcome>(
  session: HouseholdSession,
  db: Database,
  failure: string,
  answer: (household: HouseholdAccountsRepository, tx: DatabaseOrTransaction) => Promise<Outcome>,
): Promise<Outcome | SimpleOutcome<"not_found" | "failed">> {
  try {
    return await db.transaction(async (tx) => {
      await createSyncUserRepository(userScope(session)).lockMemberships(tx, [session.householdId]);
      const destination = await lockMembershipScope(tx, session.userId, session.householdId);
      if (!destination) {
        return { status: "not_found" as const };
      }
      const household = createHouseholdAccountsRepository(destination, userScope(session));
      await household.lockAccounts(tx);
      return answer(household, tx);
    });
  } catch (error) {
    console.warn(`sync: ${failure} failed (${errorName(error)})`);
    return { status: "failed" };
  }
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
  const answered = [input.accountId, input.otherAccountId];
  return answering<MergeAccountsOutcome>(
    session,
    db,
    "holding out a repeated account",
    async (household, tx) => {
      const pair = (await findRepeatedPairs(household, tx, now)).find((each) =>
        each.every((account) => answered.includes(account.id)),
      );
      if (!pair) {
        return { status: "not_found" };
      }
      const before = staleBefore(now);
      const [older, newer] = pair;
      const stays = pickCountedCopy(pair, before) ?? older;
      const leaves = stays === older ? newer : older;
      if (!(await household.holdOut(tx, leaves.id, stays.id, false))) {
        return { status: "not_found" };
      }
      await electCountedCopies(household, tx, stays.connectionId, before);
      return { status: "ok", held: describeTo(session.userId, leaves) };
    },
  );
}

export type SeparateAccountsOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

export async function separateAccounts(
  input: AccountPairFormInput,
  session: HouseholdSession,
  db: Database,
  now: Date = new Date(),
): Promise<SeparateAccountsOutcome> {
  const answered = [input.accountId, input.otherAccountId];
  return answering<SeparateAccountsOutcome>(
    session,
    db,
    "declaring accounts separate",
    async (household, tx) => {
      const asked = (await findRepeatedPairs(household, tx, now)).some((pair) =>
        pair.every((account) => answered.includes(account.id)),
      );
      return {
        status:
          asked && (await household.declareSeparate(tx, input.accountId, input.otherAccountId))
            ? "ok"
            : "not_found",
      };
    },
  );
}

// Takes an answer back, so the page compares the two again.
export async function askAgainAboutAccounts(
  input: AccountPairFormInput,
  session: HouseholdSession,
  db: Database,
): Promise<SeparateAccountsOutcome> {
  return answering<SeparateAccountsOutcome>(
    session,
    db,
    "asking about accounts again",
    async (household, tx) => {
      const forgotten = await household.forgetSeparate(tx, input.accountId, input.otherAccountId);
      return { status: forgotten ? "ok" : "not_found" };
    },
  );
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
      if (found) {
        await repository.lockMemberships(tx, [found.householdId]);
      }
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
        await household.takeBackReserveMark(tx, accountId, held.sameAsAccountId);
      }
      const accountName = await repository.returnHeldOut(tx, accountId, destination);
      return accountName === null ? { status: "not_found" } : { status: "ok", accountName };
    });
  } catch (error) {
    console.warn(`sync: counting a held out account failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
