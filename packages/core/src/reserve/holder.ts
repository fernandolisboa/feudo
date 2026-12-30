// What one account of the household says about who holds what was connected
// with it.
export type HolderEvidence = {
  connectionId: string;
  userId: string;
  holderDocumentHash: string | null;
};

function onlyHash(evidence: readonly HolderEvidence[]): string | null {
  const hashes = new Set(
    evidence.flatMap((entry) =>
      entry.holderDocumentHash === null ? [] : [entry.holderDocumentHash],
    ),
  );
  const [first] = hashes;
  return hashes.size === 1 && first !== undefined ? first : null;
}

// The provider names no holder on investments. A Meu Pluggy login is per CPF
// (ADR-0005), which is why the connecting user's other accounts are evidence.
export function resolveHolderHash(
  position: {
    holderDocumentHash: string | null;
    connectionId: string;
    connectionUserId: string;
  },
  evidence: readonly HolderEvidence[],
): string | null {
  return (
    position.holderDocumentHash ??
    onlyHash(evidence.filter((entry) => entry.connectionId === position.connectionId)) ??
    onlyHash(evidence.filter((entry) => entry.userId === position.connectionUserId))
  );
}
