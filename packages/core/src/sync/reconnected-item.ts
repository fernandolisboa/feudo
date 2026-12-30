import { shiftIsoDate } from "../ledger/year-month";

import {
  agrees,
  compare,
  groupBy,
  hasRows,
  holderCompatible,
  holdsTransactions,
  incomingAgrees,
  ruledOutByRows,
  sameAttributes,
  sameBalance,
  sameKind,
  sharesARow,
  sharesDistinctiveRows,
  attributesOf,
  type Candidate,
  type ReconnectedAccount,
  type StoredReconnectedAccount,
  type TransactionKeyPair,
} from "./account-evidence";

export type {
  ReconnectedAccount,
  ReconnectedTransaction,
  StoredReconnectedAccount,
  TransactionKeyPair,
} from "./account-evidence";

export type ReconnectedAccountMatch = {
  storedKey: string;
  incomingKey: string;
  reconcileFrom: string;
  transactions: TransactionKeyPair[];
  missing: string[];
};

export type ReconnectedItemMatch =
  { status: "different_accounts" } | { status: "ok"; accounts: ReconnectedAccountMatch[] };

function provesItself(candidate: Candidate): boolean {
  return (
    holdsTransactions(candidate.stored) &&
    candidate.overlap > 0 &&
    agrees(candidate) &&
    incomingAgrees(candidate) &&
    (sharesDistinctiveRows(candidate) ||
      (sameAttributes(candidate) && sameBalance(candidate) && sharesARow(candidate)))
  );
}

// Positions nothing tells apart, as many on each side: whichever takes which,
// the household holds the same, so they pair in order of balance.
function pairTwinInvestments(candidates: readonly Candidate[]): Candidate[] {
  const twins = candidates.filter(
    (candidate) => candidate.stored.type === "investment" && !candidate.stored.closed,
  );
  const groups = groupBy(twins.filter(sameAttributes), ({ stored }) =>
    JSON.stringify([stored.currency, ...attributesOf(stored)]),
  );
  return [...groups.values()].flatMap((group) => {
    const byBalance = (a: ReconnectedAccount, b: ReconnectedAccount) =>
      a.balanceCentavos - b.balanceCentavos;
    const olds = [...new Set(group.map((candidate) => candidate.stored))].sort(byBalance);
    const news = [...new Set(group.map((candidate) => candidate.incoming))].sort(byBalance);
    if (olds.length !== news.length || group.length !== olds.length * news.length) {
      return [];
    }
    return group.filter(
      (candidate) => olds.indexOf(candidate.stored) === news.indexOf(candidate.incoming),
    );
  });
}

function reconcileFromOf({ stored, start, transactions }: Candidate, windowStart: string): string {
  const matched = new Set(transactions.map((pair) => pair.storedKey));
  const before = stored.transactions
    .filter((row) => start !== null && row.date < start && !matched.has(row.key))
    .map((row) => row.date)
    .sort()
    .at(-1);
  return before === undefined ? windowStart : shiftIsoDate(before, 1);
}

function byStrength(a: Candidate, b: Candidate): number {
  return (
    b.transactions.length - a.transactions.length ||
    Number(sameAttributes(b)) - Number(sameAttributes(a)) ||
    a.missing.length - b.missing.length
  );
}

// Which account of the new item is each stored one. Accounts are only paired
// one to one, and a doubt refuses the whole item rather than count money twice.
export function matchReconnectedItem(
  stored: readonly StoredReconnectedAccount[],
  incoming: readonly ReconnectedAccount[],
  windowStart: string,
): ReconnectedItemMatch {
  const candidates = stored
    .flatMap((old) => incoming.map((fresh) => compare(old, fresh)))
    .filter((candidate) => sameKind(candidate) && holderCompatible(candidate));
  const taken = new Map<StoredReconnectedAccount, Candidate>();
  const claimed = new Set<ReconnectedAccount>();
  const proven = new Set<Candidate>();
  const free = (candidate: Candidate) =>
    !taken.has(candidate.stored) && !claimed.has(candidate.incoming);
  const take = (candidate: Candidate) => {
    taken.set(candidate.stored, candidate);
    claimed.add(candidate.incoming);
  };
  const takeAsProven = (candidate: Candidate) => {
    if (free(candidate)) {
      take(candidate);
      proven.add(candidate);
    }
  };

  candidates
    .filter((candidate) => candidate.stored.key === candidate.incoming.key)
    .forEach(takeAsProven);
  candidates.filter(provesItself).sort(byStrength).forEach(takeAsProven);

  for (const withBalance of [true, false]) {
    const alike = candidates.filter(
      (candidate) =>
        free(candidate) &&
        !ruledOutByRows(candidate) &&
        sameAttributes(candidate) &&
        (!withBalance || sameBalance(candidate)),
    );
    const perStored = groupBy(alike, (candidate) => candidate.stored.key);
    const perIncoming = groupBy(alike, (candidate) => candidate.incoming.key);
    alike
      .filter(
        (candidate) =>
          perStored.get(candidate.stored.key)?.length === 1 &&
          perIncoming.get(candidate.incoming.key)?.length === 1,
      )
      .forEach(take);
  }

  pairTwinInvestments(candidates.filter(free)).forEach(take);

  const unprovenHistory = stored.some(hasRows) && proven.size === 0;
  const countedTwice = stored.some(
    (old) =>
      !taken.has(old) &&
      !old.closed &&
      hasRows(old) &&
      incoming.some((fresh) => !claimed.has(fresh) && fresh.type === old.type),
  );
  // A closed account taken while an open one of its type is left over says the
  // item is an earlier one, whose accounts are not these.
  const reopenedInstead = stored.some(
    (old) =>
      !taken.has(old) &&
      !old.closed &&
      hasRows(old) &&
      [...taken.keys()].some((other) => other.closed && other.type === old.type),
  );
  // With nothing but attributes to go by, the two items must be the same list,
  // investments bought since apart.
  const unprovenLeftover =
    proven.size === 0 &&
    (stored.some((old) => !old.closed && !taken.has(old)) ||
      incoming.some((fresh) => !claimed.has(fresh) && fresh.type !== "investment"));
  // A closed account left out whose rows the new item lists again under another
  // account would count them twice.
  const listedAgain = candidates
    .filter(free)
    .some((candidate) => candidate.stored.closed && candidate.transactions.length > 0);
  const refused =
    unprovenHistory || countedTwice || listedAgain || reopenedInstead || unprovenLeftover;
  if (taken.size === 0 || refused) {
    return { status: "different_accounts" };
  }

  return {
    status: "ok",
    accounts: stored.flatMap((old) => {
      const match = taken.get(old);
      return match
        ? [
            {
              storedKey: old.key,
              incomingKey: match.incoming.key,
              reconcileFrom: reconcileFromOf(match, windowStart),
              transactions: match.transactions,
              missing: match.missing,
            },
          ]
        : [];
    }),
  };
}
