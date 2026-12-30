export type AccountCopy = {
  id: string;
  closed: boolean;
  asOf: Date;
  createdAt: Date;
};

// Which copy of one account a household counts (ADR-0005, third amendment of
// 2026-12-30). `bank_account_give_back_held_out` orders the same way.
export function pickCountedCopy<Copy extends AccountCopy>(
  copies: readonly Copy[],
  staleBefore: Date,
): Copy | undefined {
  // Every copy read since `staleBefore` is up to date, and they tie.
  const freshness = (copy: Copy) =>
    copy.closed ? 0 : Math.min(copy.asOf.getTime(), staleBefore.getTime());
  return [...copies].sort(
    (a, b) =>
      Number(a.closed) - Number(b.closed) ||
      freshness(b) - freshness(a) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.id < b.id ? -1 : 1),
  )[0];
}
