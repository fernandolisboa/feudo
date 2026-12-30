export type CopyKind = "own" | "ownClosed" | "other" | "otherClosed";

export function copyKind({ isOwn, closed }: { isOwn: boolean; closed: boolean }): CopyKind {
  if (isOwn) {
    return closed ? "ownClosed" : "own";
  }
  return closed ? "otherClosed" : "other";
}
