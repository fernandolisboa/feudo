import {
  agrees,
  compare,
  ENOUGH_ROWS_ALONE,
  holderCompatible,
  holdsTransactions,
  ruledOutByRows,
  sameAttributes,
  sameKind,
  type Candidate,
  type ReconnectedAccount,
  type StoredReconnectedAccount,
} from "./account-evidence";

export type SameAccountEvidence = "rows" | "attributes";

export type SameAccountPair = {
  storedKey: string;
  incomingKey: string;
  evidence: SameAccountEvidence;
};

// The holder is left out: a joint account can come back under either one.
function sharesRows(candidate: Candidate): boolean {
  return (
    holdsTransactions(candidate.stored) &&
    candidate.transactions.length >= ENOUGH_ROWS_ALONE &&
    agrees(candidate)
  );
}

const sameBalance = ({ stored, incoming }: Candidate) =>
  stored.balanceCentavos !== 0 && stored.balanceCentavos === incoming.balanceCentavos;

function looksAlike(candidate: Candidate): boolean {
  const { stored, transactions } = candidate;
  const datedInvestment =
    stored.type === "investment" && (stored.dueDate !== null || stored.acquisitionDate !== null);
  return (
    !stored.closed &&
    holderCompatible(candidate) &&
    sameAttributes(candidate) &&
    !ruledOutByRows(candidate) &&
    (sameBalance(candidate) || datedInvestment || transactions.length > 0)
  );
}

function byStrength(a: Candidate, b: Candidate): number {
  return (
    Number(a.stored.closed) - Number(b.stored.closed) ||
    b.transactions.length - a.transactions.length ||
    Number(sameBalance(b)) - Number(sameBalance(a)) ||
    Number(sameAttributes(b)) - Number(sameAttributes(a)) ||
    a.missing.length - b.missing.length
  );
}

// Which incoming accounts are ones already stored under another connection.
export function findSameAccounts(
  stored: readonly StoredReconnectedAccount[],
  incoming: readonly ReconnectedAccount[],
): SameAccountPair[] {
  const candidates = stored
    .flatMap((old) => incoming.map((fresh) => compare(old, fresh)))
    .filter(sameKind)
    .sort(byStrength);
  const takenStored = new Set<string>();
  const takenIncoming = new Set<string>();
  const pairs: SameAccountPair[] = [];
  const passes: [SameAccountEvidence, (candidate: Candidate) => boolean][] = [
    ["rows", sharesRows],
    ["attributes", looksAlike],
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
