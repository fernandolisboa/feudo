export type CopyKind = "own" | "ownClosed" | "other" | "otherClosed";

// Which sentence says why an account stays out, by the copy that counts.
export function copyKind({ isOwn, closed }: { isOwn: boolean; closed: boolean }): CopyKind {
  if (isOwn) {
    return closed ? "ownClosed" : "own";
  }
  return closed ? "otherClosed" : "other";
}
