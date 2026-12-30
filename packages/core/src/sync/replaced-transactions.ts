import { shiftIsoDate } from "../ledger/year-month";
import { foldDescription } from "../ledger/categories/description";
import type { TransactionDirection } from "../ledger/categories/taxonomy";

export type ReplaceableTransaction = {
  id: string;
  accountId: string;
  type: TransactionDirection;
  amountCentavos: number;
  currency: string;
  date: string;
  description: string;
  counterpartDocumentHash: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

export type ReplacedTransaction = { removedId: string; replacementId: string };

// Below seven, so a weekly payment of the same amount never matches.
export const MAX_REPLACEMENT_DATE_GAP_DAYS = 5;

const NUMERIC_TOKEN = /^[0-9]+$/;

function wordsOf(folded: string): Set<string> {
  return new Set(folded.split(" ").filter((token) => token !== "" && !NUMERIC_TOKEN.test(token)));
}

export function similarDescriptions(a: string, b: string): boolean {
  const foldedA = foldDescription(a);
  const foldedB = foldDescription(b);
  const wordsA = wordsOf(foldedA);
  const wordsB = wordsOf(foldedB);
  if (wordsA.size === 0 || wordsB.size === 0) {
    return foldedA === foldedB;
  }
  const [shorter, longer] = wordsA.size <= wordsB.size ? [wordsA, wordsB] : [wordsB, wordsA];
  return [...shorter].every((word) => longer.has(word));
}

function couldReplace(later: ReplaceableTransaction, gone: ReplaceableTransaction): boolean {
  return (
    later.accountId === gone.accountId &&
    later.type === gone.type &&
    later.amountCentavos === gone.amountCentavos &&
    later.currency === gone.currency &&
    later.date >= shiftIsoDate(gone.date, -MAX_REPLACEMENT_DATE_GAP_DAYS) &&
    later.date <= shiftIsoDate(gone.date, MAX_REPLACEMENT_DATE_GAP_DAYS) &&
    // Listed together once means two transactions, not one under two ids.
    later.firstSeenAt > gone.lastSeenAt &&
    (later.counterpartDocumentHash === null ||
      gone.counterpartDocumentHash === null ||
      later.counterpartDocumentHash === gone.counterpartDocumentHash) &&
    similarDescriptions(later.description, gone.description)
  );
}

function identityOf(row: ReplaceableTransaction): string {
  return JSON.stringify([
    row.accountId,
    row.type,
    row.amountCentavos,
    row.currency,
    row.date,
    foldDescription(row.description),
    row.counterpartDocumentHash,
  ]);
}

const byId = (a: ReplaceableTransaction, b: ReplaceableTransaction) => (a.id < b.id ? -1 : 1);

type Claim = { gone: ReplaceableTransaction; candidates: ReplaceableTransaction[] };

// k removed rows that nothing tells apart, claiming the same k live ones that
// nothing tells apart either and that nobody else claims: whichever takes which,
// the household holds the same.
function pairInterchangeable(
  claims: readonly Claim[],
  claimCounts: ReadonlyMap<string, number>,
): ReplacedTransaction[] {
  const olds = claims.map((claim) => claim.gone).sort(byId);
  const news = [...(claims[0]?.candidates ?? [])].sort(byId);
  const listed = new Set(news.map((row) => row.id));
  const interchangeable =
    news.length === olds.length &&
    new Set(news.map(identityOf)).size === 1 &&
    news.every((row) => claimCounts.get(row.id) === olds.length) &&
    claims.every(
      ({ candidates }) =>
        candidates.length === news.length && candidates.every((row) => listed.has(row.id)),
    );
  return interchangeable
    ? olds.flatMap((gone, index) => {
        const later = news[index];
        return later ? [{ removedId: gone.id, replacementId: later.id }] : [];
      })
    : [];
}

function replacementGroups(
  removed: readonly ReplaceableTransaction[],
  live: readonly ReplaceableTransaction[],
  settled: ReadonlySet<string> = new Set(),
): ReplacedTransaction[][] {
  const claims = removed
    .filter((gone) => !settled.has(gone.id))
    .filter((gone) => !removed.some((later) => later.id !== gone.id && couldReplace(later, gone)))
    .map((gone) => ({
      gone,
      candidates: live.filter((later) => !settled.has(later.id) && couldReplace(later, gone)),
    }));
  const claimCounts = new Map<string, number>();
  for (const { candidates } of claims) {
    for (const candidate of candidates) {
      claimCounts.set(candidate.id, (claimCounts.get(candidate.id) ?? 0) + 1);
    }
  }
  const groups = new Map<string, Claim[]>();
  for (const claim of claims) {
    const key = identityOf(claim.gone);
    groups.set(key, [...(groups.get(key) ?? []), claim]);
  }
  return [...groups.values()].map((group) => pairInterchangeable(group, claimCounts));
}

// Which live row is each removed one under a new id. Any ambiguity, on either
// side, is no pair. A removed row that another removed row already replaced is
// out: in a chain A, B, C only B speaks for the transaction.
export function findReplacedTransactions(
  removed: readonly ReplaceableTransaction[],
  live: readonly ReplaceableTransaction[],
): ReplacedTransaction[] {
  return replacementGroups(removed, live).flat();
}

export type ReplacementRun = { removed: ReadonlySet<string>; arrived: ReadonlySet<string> };

// A group counts whole when any of its pairs is new: identical rows replaced
// over several runs only pair up when the last one arrives. A pair an earlier
// run made is out, so a choice cleared on its replacement since stays cleared.
export function findReplacementsToCarry(
  removed: readonly ReplaceableTransaction[],
  live: readonly ReplaceableTransaction[],
  run: ReplacementRun,
): ReplacedTransaction[] {
  const madeBefore = findReplacedTransactions(
    removed.filter((row) => !run.removed.has(row.id)),
    [
      ...live.filter((row) => !run.arrived.has(row.id)),
      ...removed.filter((row) => run.removed.has(row.id)),
    ],
  );
  const settled = new Set(madeBefore.flatMap((pair) => [pair.removedId, pair.replacementId]));
  // Removed again in this run, it is what the next row replaces.
  for (const id of run.removed) {
    settled.delete(id);
  }
  return replacementGroups(removed, live, settled)
    .filter((group) =>
      group.some((pair) => run.removed.has(pair.removedId) || run.arrived.has(pair.replacementId)),
    )
    .flat();
}
