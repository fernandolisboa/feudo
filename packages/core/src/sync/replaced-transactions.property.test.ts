import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { findReplacedTransactions, type ReplaceableTransaction } from "./replaced-transactions";

const instant = (day: number) => new Date(Date.UTC(2026, 8, day, 6));

const rowArbitrary = fc
  .record({
    accountId: fc.constantFrom("one", "two"),
    type: fc.constantFrom("debit" as const, "credit" as const),
    amountCentavos: fc.constantFrom(1000, 2000),
    date: fc.constantFrom("2026-09-01", "2026-09-04", "2026-09-09"),
    description: fc.constantFrom("PADARIA", "PADARIA CENTRO", "MERCADO", "123"),
    counterpartDocumentHash: fc.constantFrom(null, "a", "b"),
    seen: fc.integer({ min: 1, max: 4 }),
  })
  .map(({ seen, ...row }) => ({
    ...row,
    currency: "BRL",
    firstSeenAt: instant(seen),
    lastSeenAt: instant(seen),
  }));

function rows(prefix: string): fc.Arbitrary<ReplaceableTransaction[]> {
  return fc
    .array(rowArbitrary, { maxLength: 8 })
    .map((list) => list.map((row, index) => ({ ...row, id: `${prefix}${String(index)}` })));
}

const inOrder = (pairs: { removedId: string; replacementId: string }[]) =>
  pairs.map((pair) => `${pair.removedId}>${pair.replacementId}`).sort();

describe("findReplacedTransactions properties", () => {
  it("is one-to-one", () => {
    fc.assert(
      fc.property(rows("r"), rows("l"), (removed, live) => {
        const pairs = findReplacedTransactions(removed, live);
        expect(new Set(pairs.map((pair) => pair.removedId)).size).toBe(pairs.length);
        expect(new Set(pairs.map((pair) => pair.replacementId)).size).toBe(pairs.length);
      }),
    );
  });

  it("does not depend on the order of the rows", () => {
    fc.assert(
      fc.property(
        rows("r").chain((list) =>
          fc.tuple(
            fc.constant(list),
            fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
          ),
        ),
        rows("l").chain((list) =>
          fc.tuple(
            fc.constant(list),
            fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
          ),
        ),
        ([removed, shuffledRemoved], [live, shuffledLive]) => {
          expect(inOrder(findReplacedTransactions(shuffledRemoved, shuffledLive))).toEqual(
            inOrder(findReplacedTransactions(removed, live)),
          );
        },
      ),
    );
  });

  it("never picks between two identical candidates", () => {
    fc.assert(
      fc.property(rows("r"), rowArbitrary, (removed, candidate) => {
        const twins = [
          { ...candidate, id: "twin-a" },
          { ...candidate, id: "twin-b" },
        ];
        expect(findReplacedTransactions(removed, twins)).toEqual([]);
      }),
    );
  });
});
