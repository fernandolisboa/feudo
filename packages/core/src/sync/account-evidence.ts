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

const EVIDENCE_AGREEMENT_PERCENT = 70;
export const ENOUGH_ROWS_ALONE = 3;

type Row = ReconnectedTransaction;
type Rule = (stored: Row, incoming: Row) => boolean;

function moneyKey(row: Row): string {
  return `${row.type}|${String(row.amountCentavos)}|${row.currency}`;
}

function dayKey(row: Row): string {
  return `${moneyKey(row)}|${row.date}`;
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

export type Candidate = {
  stored: StoredReconnectedAccount;
  incoming: ReconnectedAccount;
  start: string | null;
  transactions: TransactionKeyPair[];
  missing: string[];
  overlap: number;
};

export function compare(stored: StoredReconnectedAccount, incoming: ReconnectedAccount): Candidate {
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

export function agrees({ overlap, missing }: Candidate): boolean {
  return (overlap - missing.length) * 100 >= overlap * EVIDENCE_AGREEMENT_PERCENT;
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
  if (overlap >= ENOUGH_ROWS_ALONE) {
    return !agrees(candidate);
  }
  return stored.transactions.some(
    (row) => missing.includes(row.key) && !revisedIn(row, incoming.transactions),
  );
}

export function attributesOf(account: ReconnectedAccount): unknown[] {
  return [account.productType, account.name, account.dueDate, account.acquisitionDate];
}

export function sameAttributes({ stored, incoming }: Candidate): boolean {
  return JSON.stringify(attributesOf(stored)) === JSON.stringify(attributesOf(incoming));
}
