import {
  compare,
  holdsTransactions,
  incomingAgrees,
  sameAttributes,
  closeMoney,
  sameMoney,
  sameKind,
  sharesARow,
  sharesDistinctiveRows,
  storedAgrees,
  type Candidate,
  type ReconnectedAccount,
  type StoredReconnectedAccount,
} from "./account-evidence";

export type SameAccountEvidence = "proven" | "possible";

export type SameAccountPair = {
  storedKey: string;
  incomingKey: string;
  evidence: SameAccountEvidence;
};

const rowsAgree = (candidate: Candidate) => storedAgrees(candidate) && incomingAgrees(candidate);

// The holder is left out of both: each person's copy of a joint account carries
// that person's document.
function isProven(candidate: Candidate): boolean {
  return (
    holdsTransactions(candidate.stored) && rowsAgree(candidate) && sharesDistinctiveRows(candidate)
  );
}

function isPossible(candidate: Candidate): boolean {
  const { stored, plausible } = candidate;
  if (stored.closed || !rowsAgree(candidate)) {
    return false;
  }
  const sameInvestment =
    stored.type === "investment" &&
    (stored.dueDate !== null || stored.acquisitionDate !== null || closeMoney(candidate));
  return sameAttributes(candidate)
    ? sameMoney(candidate) || sameInvestment || plausible.length > 0
    : sameMoney(candidate) && sharesARow(candidate);
}

const balanceGap = ({ stored, incoming }: Candidate) =>
  Math.abs(stored.balanceCentavos - incoming.balanceCentavos);

function byStrength(a: Candidate, b: Candidate): number {
  return (
    Number(a.stored.closed) - Number(b.stored.closed) ||
    b.plausible.length - a.plausible.length ||
    Number(sameMoney(b)) - Number(sameMoney(a)) ||
    Number(sameAttributes(b)) - Number(sameAttributes(a)) ||
    a.missing.length - b.missing.length ||
    balanceGap(a) - balanceGap(b)
  );
}

// Which incoming accounts are ones already stored under another connection.
export function findSameAccounts(
  stored: readonly StoredReconnectedAccount[],
  incoming: readonly ReconnectedAccount[],
  knownApart: (storedKey: string, incomingKey: string) => boolean = () => false,
): SameAccountPair[] {
  const candidates = stored
    .flatMap((old) =>
      incoming
        .filter((fresh) => !knownApart(old.key, fresh.key))
        .map((fresh) => compare(old, fresh)),
    )
    .filter(sameKind)
    .sort(byStrength);
  const takenStored = new Set<string>();
  const takenIncoming = new Set<string>();
  const pairs: SameAccountPair[] = [];
  const passes: [SameAccountEvidence, (candidate: Candidate) => boolean][] = [
    ["proven", isProven],
    ["possible", isPossible],
  ];
  for (const [evidence, holds] of passes) {
    for (const candidate of candidates.filter(holds)) {
      const storedKey = candidate.stored.key;
      const incomingKey = candidate.incoming.key;
      if (!takenStored.has(storedKey) && !takenIncoming.has(incomingKey)) {
        takenStored.add(storedKey);
        takenIncoming.add(incomingKey);
        pairs.push({ storedKey, incomingKey, evidence });
      }
    }
  }
  return pairs;
}
