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
  occurredAt: Date | null;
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

const EVIDENCE_AGREEMENT_PERCENT = 70;
const ENOUGH_ROWS_TO_JUDGE = 3;
const ENOUGH_AMOUNTS = 3;
const ENOUGH_INSTANTS = 2;
const HOUR_MS = 60 * 60 * 1000;

type Row = ReconnectedTransaction;
type Rule = (stored: Row, incoming: Row) => boolean;

function moneyKey(row: Row): string {
  return `${row.type}|${String(row.amountCentavos)}|${row.currency}`;
}

function dayKey(row: Row): string {
  return `${moneyKey(row)}|${row.date}`;
}

// Banks that send no time leave a round one, which says nothing about the row.
function clockOf({ occurredAt }: Row): number | null {
  if (occurredAt === null) {
    return null;
  }
  return occurredAt.getTime() % (60 * 1000) === 0 ? null : occurredAt.getTime();
}

function sameInstant(a: Row, b: Row): boolean {
  const clock = clockOf(a);
  return clock !== null && clock === clockOf(b);
}

// Whole hours apart is the same time read in another time zone.
function atOtherTimes(a: Row, b: Row): boolean {
  const [clockA, clockB] = [clockOf(a), clockOf(b)];
  return clockA !== null && clockB !== null && (clockA - clockB) % HOUR_MS !== 0;
}

export function groupBy<Item>(
  items: readonly Item[],
  keyOf: (item: Item) => string,
): Map<string, Item[]> {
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

function matchTransactions(stored: readonly Row[], incoming: readonly Row[]): [Row, Row][] {
  const pairs: [Row, Row][] = [];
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
        olds.filter((row) => clockOf(row) !== null),
        news,
        (row) => `${moneyKey(row)}|${String(clockOf(row))}`,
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
    pairs.push(...found);
  }
  return pairs;
}

export type Candidate = {
  stored: StoredReconnectedAccount;
  incoming: ReconnectedAccount;
  start: string | null;
  transactions: TransactionKeyPair[];
  missing: string[];
  overlap: number;
  // Pairs not known to have happened at different times.
  plausible: [Row, Row][];
};

export function compare(stored: StoredReconnectedAccount, incoming: ReconnectedAccount): Candidate {
  const start = firstDay(incoming.transactions);
  const pairs = matchTransactions(stored.transactions, incoming.transactions);
  const matched = new Set(pairs.map(([old]) => old));
  const overlap = start === null ? [] : stored.transactions.filter((row) => row.date >= start);
  return {
    stored,
    incoming,
    start,
    transactions: pairs.map(([old, fresh]) => ({ storedKey: old.key, incomingKey: fresh.key })),
    missing: overlap.filter((row) => !matched.has(row)).map((row) => row.key),
    overlap: overlap.length,
    plausible: pairs.filter(([old, fresh]) => old.key === fresh.key || !atOtherTimes(old, fresh)),
  };
}

const firstDay = (rows: readonly Row[]) =>
  rows.reduce<string | null>(
    (first, row) => (first === null || row.date < first ? row.date : first),
    null,
  );

const lastDay = (rows: readonly Row[]) =>
  rows.reduce<string | null>(
    (last, row) => (last === null || row.date > last ? row.date : last),
    null,
  );

export function sameKind({ stored, incoming }: Candidate): boolean {
  return stored.type === incoming.type && stored.currency === incoming.currency;
}

export function holderCompatible({ stored, incoming }: Candidate): boolean {
  return (
    stored.holderDocumentHash === null ||
    incoming.holderDocumentHash === null ||
    stored.holderDocumentHash === incoming.holderDocumentHash
  );
}

const enoughOf = (agreeing: number, all: number) =>
  agreeing * 100 >= all * EVIDENCE_AGREEMENT_PERCENT;

// The rows of one side the other should also hold. One on or after the other
// side's last day may only not have reached it yet.
function expectedIn(rows: readonly Row[], other: readonly Row[]): Row[] {
  const [first, last] = [firstDay(other), lastDay(other)];
  return first === null || last === null
    ? []
    : rows.filter((row) => row.date >= first && row.date < last);
}

function sideAgrees(rows: readonly Row[], other: readonly Row[], paired: ReadonlySet<Row>) {
  const alone = expectedIn(rows, other).filter((row) => !paired.has(row));
  const judged = paired.size + alone.length;
  const unexplained =
    judged >= ENOUGH_ROWS_TO_JUDGE ? alone : alone.filter((row) => !revisedIn(row, other));
  return enoughOf(paired.size, paired.size + unexplained.length);
}

export function storedAgrees({ stored, incoming, plausible }: Candidate): boolean {
  return sideAgrees(
    stored.transactions,
    incoming.transactions,
    new Set(plausible.map(([old]) => old)),
  );
}

export function incomingAgrees({ stored, incoming, plausible }: Candidate): boolean {
  return sideAgrees(
    incoming.transactions,
    stored.transactions,
    new Set(plausible.map(([, fresh]) => fresh)),
  );
}

// A new item is as fresh as the stored one, so every stored row from its first
// day on is expected in it.
export function agrees({ overlap, start, plausible }: Candidate): boolean {
  const found = plausible.filter(([old]) => start !== null && old.date >= start).length;
  return enoughOf(found, overlap);
}

function supportedPairs({ plausible }: Candidate): [Row, Row][] {
  return plausible.filter(
    ([old, fresh]) =>
      old.key === fresh.key ||
      sameInstant(old, fresh) ||
      similarDescriptions(old.description, fresh.description),
  );
}

export function sharesARow(candidate: Candidate): boolean {
  return supportedPairs(candidate).length > 0;
}

// Two accounts can receive the same deposit on the same days, so one amount
// repeated proves nothing however often it comes.
export function sharesDistinctiveRows(candidate: Candidate): boolean {
  const supported = supportedPairs(candidate);
  const amounts = new Set(supported.map(([old]) => Math.abs(old.amountCentavos)));
  const timesOfDay = new Set(
    supported.flatMap(([old, fresh]) =>
      sameInstant(old, fresh) ? [(clockOf(old) ?? 0) % (24 * HOUR_MS)] : [],
    ),
  );
  return amounts.size >= ENOUGH_AMOUNTS || timesOfDay.size >= ENOUGH_INSTANTS;
}

// An account with little to compare: everything else about it is the same too.
// One deposit repeated is still a pattern two accounts share, and two empty
// accounts with one deposit in common are too alike to tell.
export function isSameQuietAccount(candidate: Candidate): boolean {
  const [first, ...others] = supportedPairs(candidate).map(([old]) => old);
  if (!first || !sameAttributes(candidate) || !sameBalance(candidate)) {
    return false;
  }
  return others.length === 0
    ? sameMoney(candidate)
    : others.some(
        (row) =>
          row.amountCentavos !== first.amountCentavos ||
          !similarDescriptions(row.description, first.description),
      );
}

export const holdsTransactions = (account: ReconnectedAccount) => account.type !== "investment";

export function hasRows(account: StoredReconnectedAccount): boolean {
  return holdsTransactions(account) && account.transactions.length > 0;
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
export function ruledOutByRows(candidate: Candidate): boolean {
  const { stored, incoming, overlap, missing } = candidate;
  if (!hasRows(stored)) {
    return false;
  }
  if (incoming.transactions.length === 0) {
    return true;
  }
  if (!incomingAgrees(candidate)) {
    return true;
  }
  if (overlap >= ENOUGH_ROWS_TO_JUDGE) {
    return !agrees(candidate);
  }
  return stored.transactions.some(
    (row) => missing.includes(row.key) && !revisedIn(row, incoming.transactions),
  );
}

export const sameBalance = ({ stored, incoming }: Candidate) =>
  stored.balanceCentavos === incoming.balanceCentavos;

// Two empty accounts have nothing in common.
export const sameMoney = (candidate: Candidate) =>
  candidate.stored.balanceCentavos !== 0 && sameBalance(candidate);

// Two connections read one investment on different days, a day's yield apart.
export function closeMoney({ stored, incoming }: Candidate): boolean {
  const [one, other] = [stored.balanceCentavos, incoming.balanceCentavos];
  return Math.abs(one - other) * 100 <= Math.max(one, other) && one !== 0;
}

export function attributesOf(account: ReconnectedAccount): unknown[] {
  return [account.productType, account.name, account.dueDate, account.acquisitionDate];
}

export function sameAttributes({ stored, incoming }: Candidate): boolean {
  return JSON.stringify(attributesOf(stored)) === JSON.stringify(attributesOf(incoming));
}
