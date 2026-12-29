import { foldDescription } from "../ledger/categories/description";
import type { TransactionDirection } from "../ledger/categories/taxonomy";
import type { LedgerAccountType } from "../ledger/transfers/resolve-ledger";
import { shiftIsoDate } from "../ledger/year-month";

import { MAX_REPLACEMENT_DATE_GAP_DAYS, similarDescriptions } from "./replaced-transactions";

export type ReconnectedTransaction = {
  key: string;
  type: TransactionDirection;
  amountCentavos: number;
  currency: string;
  date: string;
  description: string;
};

export type ReconnectedAccount = {
  key: string;
  type: LedgerAccountType;
  productType: string | null;
  name: string;
  currency: string;
  balanceCentavos: number;
  holderDocumentHash: string | null;
  dueDate: string | null;
  acquisitionDate: string | null;
  transactions: readonly ReconnectedTransaction[];
};

// Its transactions are the live rows dated from the twelve-month window's start on.
export type StoredReconnectedAccount = ReconnectedAccount & { closed: boolean };

export type TransactionKeyPair = { storedKey: string; incomingKey: string };

export type ReconnectedAccountMatch = {
  storedKey: string;
  incomingKey: string;
  reconcileFrom: string;
  transactions: TransactionKeyPair[];
  missing: string[];
};

export type ReconnectedItemMatch =
  { status: "different_accounts" } | { status: "ok"; accounts: ReconnectedAccountMatch[] };

const EVIDENCE_AGREEMENT_PERCENT = 70;
const ENOUGH_ROWS_ALONE = 3;

type Row = ReconnectedTransaction;
type Rule = (stored: Row, incoming: Row) => boolean;

function moneyKey(row: Row): string {
  return `${row.type}|${String(row.amountCentavos)}|${row.currency}`;
}

function dayKey(row: Row): string {
  return `${moneyKey(row)}|${row.date}`;
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}

function pairInOrder(
  stored: readonly Row[],
  incoming: readonly Row[],
  keyOf: (row: Row) => string,
  accepts: (stored: number, incoming: number) => boolean,
): [Row, Row][] {
  const groups = groupBy(incoming, keyOf);
  return [...groupBy(stored, keyOf)].flatMap(([key, olds]) => {
    const news = groups.get(key) ?? [];
    if (!accepts(olds.length, news.length)) {
      return [];
    }
    return olds.flatMap((old, index): [Row, Row][] => {
      const fresh = news[index];
      return fresh ? [[old, fresh]] : [];
    });
  });
}

const redated: Rule = (stored, incoming) =>
  incoming.date >= shiftIsoDate(stored.date, -MAX_REPLACEMENT_DATE_GAP_DAYS) &&
  incoming.date <= shiftIsoDate(stored.date, MAX_REPLACEMENT_DATE_GAP_DAYS) &&
  similarDescriptions(stored.description, incoming.description);

function pairUniquely(stored: readonly Row[], incoming: readonly Row[], rule: Rule): [Row, Row][] {
  const groups = groupBy(incoming, moneyKey);
  const claims = stored.map((old) => ({
    old,
    candidates: (groups.get(moneyKey(old)) ?? []).filter((fresh) => rule(old, fresh)),
  }));
  const claimants = new Map<Row, number>();
  for (const { candidates } of claims) {
    for (const candidate of candidates) {
      claimants.set(candidate, (claimants.get(candidate) ?? 0) + 1);
    }
  }
  return claims.flatMap(({ old, candidates }): [Row, Row][] => {
    const [candidate, ...others] = candidates;
    return candidate && others.length === 0 && claimants.get(candidate) === 1
      ? [[old, candidate]]
      : [];
  });
}

function matchTransactions(stored: readonly Row[], incoming: readonly Row[]): TransactionKeyPair[] {
  const pairs: TransactionKeyPair[] = [];
  let olds = [...stored];
  let news = [...incoming];
  const passes: (() => [Row, Row][])[] = [
    () =>
      pairInOrder(
        olds,
        news,
        (row) => row.key,
        () => true,
      ),
    () =>
      pairInOrder(
        olds,
        news,
        (row) => `${dayKey(row)}|${foldDescription(row.description)}`,
        () => true,
      ),
    () =>
      pairUniquely(
        olds,
        news,
        (before, after) =>
          before.date === after.date && similarDescriptions(before.description, after.description),
      ),
    // As many on each side are interchangeable for money, whatever they say.
    () => pairInOrder(olds, news, dayKey, (before, after) => before === after),
    () => pairUniquely(olds, news, redated),
  ];
  for (const pass of passes) {
    const found = pass();
    const takenOld = new Set(found.map(([old]) => old));
    const takenNew = new Set(found.map(([, fresh]) => fresh));
    olds = olds.filter((row) => !takenOld.has(row));
    news = news.filter((row) => !takenNew.has(row));
    pairs.push(...found.map(([old, fresh]) => ({ storedKey: old.key, incomingKey: fresh.key })));
  }
  return pairs;
}

type Candidate = {
  stored: StoredReconnectedAccount;
  incoming: ReconnectedAccount;
  start: string | null;
  transactions: TransactionKeyPair[];
  missing: string[];
  overlap: number;
};

function compare(stored: StoredReconnectedAccount, incoming: ReconnectedAccount): Candidate {
  const start = incoming.transactions.reduce<string | null>(
    (earliest, row) => (earliest === null || row.date < earliest ? row.date : earliest),
    null,
  );
  const transactions = matchTransactions(stored.transactions, incoming.transactions);
  const matched = new Set(transactions.map((pair) => pair.storedKey));
  const overlap = start === null ? [] : stored.transactions.filter((row) => row.date >= start);
  return {
    stored,
    incoming,
    start,
    transactions,
    missing: overlap.filter((row) => !matched.has(row.key)).map((row) => row.key),
    overlap: overlap.length,
  };
}

function compatible({ stored, incoming }: Candidate): boolean {
  return (
    stored.type === incoming.type &&
    stored.currency === incoming.currency &&
    (stored.holderDocumentHash === null ||
      incoming.holderDocumentHash === null ||
      stored.holderDocumentHash === incoming.holderDocumentHash)
  );
}

function agrees({ overlap, missing }: Candidate): boolean {
  return (overlap - missing.length) * 100 >= overlap * EVIDENCE_AGREEMENT_PERCENT;
}

const holdsTransactions = (account: ReconnectedAccount) => account.type !== "investment";

function hasRows(account: StoredReconnectedAccount): boolean {
  return holdsTransactions(account) && account.transactions.length > 0;
}

function provesItself(candidate: Candidate): boolean {
  return (
    holdsTransactions(candidate.stored) &&
    candidate.overlap > 0 &&
    agrees(candidate) &&
    (candidate.transactions.length >= ENOUGH_ROWS_ALONE || sameAttributes(candidate))
  );
}

// Whether the incoming rows hold this one with its amount or date revised.
function revisedIn(row: Row, incoming: readonly Row[]): boolean {
  return incoming.some(
    (each) => each.type === row.type && each.currency === row.currency && redated(row, each),
  );
}

// Either its transactions say it is another account, or the new item may still
// be loading this one. A row or two cannot be judged by how many agree, so each
// one gone has to be there revised.
function ruledOutByRows(candidate: Candidate): boolean {
  const { stored, incoming, overlap, missing } = candidate;
  if (!hasRows(stored)) {
    return false;
  }
  if (incoming.transactions.length === 0) {
    return true;
  }
  if (overlap >= ENOUGH_ROWS_ALONE) {
    return !agrees(candidate);
  }
  return stored.transactions.some(
    (row) => missing.includes(row.key) && !revisedIn(row, incoming.transactions),
  );
}

function attributesOf(account: ReconnectedAccount): unknown[] {
  return [account.productType, account.name, account.dueDate, account.acquisitionDate];
}

function sameAttributes({ stored, incoming }: Candidate): boolean {
  return JSON.stringify(attributesOf(stored)) === JSON.stringify(attributesOf(incoming));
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
    .filter(compatible);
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
        (!withBalance || candidate.stored.balanceCentavos === candidate.incoming.balanceCentavos),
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
