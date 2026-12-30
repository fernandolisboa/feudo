import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  findReplacedTransactions,
  findReplacementsToCarry,
  type ReplaceableTransaction,
} from "./replaced-transactions";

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

const identity = (row: ReplaceableTransaction) =>
  JSON.stringify([
    row.accountId,
    row.type,
    row.amountCentavos,
    row.date,
    row.description,
    row.counterpartDocumentHash,
  ]);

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

  it("picks between two identical candidates only for two identical removed rows", () => {
    fc.assert(
      fc.property(rows("r"), rowArbitrary, (removed, candidate) => {
        const twins = [
          { ...candidate, id: "twin-a" },
          { ...candidate, id: "twin-b" },
        ];
        const pairs = findReplacedTransactions(removed, twins);
        const claimants = pairs.map((pair) => removed.find((row) => row.id === pair.removedId));
        expect([0, 2]).toContain(pairs.length);
        expect(new Set(claimants.map((row) => row && identity(row))).size).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("never pairs with a row outside the group", () => {
    fc.assert(
      fc.property(rows("r"), rows("l"), (removed, live) => {
        for (const pair of findReplacedTransactions(removed, live)) {
          const gone = removed.find((row) => row.id === pair.removedId);
          const later = live.find((row) => row.id === pair.replacementId);
          expect(gone && later && findReplacedTransactions([gone], [later])).toEqual([pair]);
        }
      }),
    );
  });
});

describe("findReplacementsToCarry properties", () => {
  it("carries each of k identical rows once, however their replacements are spread over runs", () => {
    fc.assert(
      fc.property(
        rowArbitrary,
        fc.array(fc.integer({ min: 2, max: 6 }), { minLength: 1, maxLength: 6 }),
        (base, arrivals) => {
          const seenOn = (day: number) => ({ firstSeenAt: instant(day), lastSeenAt: instant(day) });
          const olds = arrivals.map((_, index) => ({
            ...base,
            ...seenOn(1),
            id: `old${String(index)}`,
          }));
          const news = arrivals.map((day, index) => ({
            ...base,
            ...seenOn(day),
            id: `new${String(index)}`,
          }));
          const carried = [2, 3, 4, 5, 6, 7].flatMap((day) =>
            findReplacementsToCarry(
              olds,
              news.filter((row) => row.firstSeenAt <= instant(day)),
              {
                removed: new Set(day === 2 ? olds.map((row) => row.id) : []),
                arrived: new Set(
                  news
                    .filter((row) => row.firstSeenAt.getTime() === instant(day).getTime())
                    .map((row) => row.id),
                ),
              },
            ),
          );
          expect(new Set(carried.map((pair) => pair.removedId)).size).toBe(arrivals.length);
          expect(new Set(carried.map((pair) => pair.replacementId)).size).toBe(arrivals.length);
          expect(carried).toHaveLength(arrivals.length);
        },
      ),
    );
  });

  it("never returns a row that was already paired before the run", () => {
    fc.assert(
      fc.property(rows("r"), rows("l"), fc.integer({ min: 1, max: 4 }), (removed, live, day) => {
        const arrived = live.filter((row) => row.firstSeenAt.getTime() === instant(day).getTime());
        const before = findReplacedTransactions(
          removed,
          live.filter((row) => !arrived.includes(row)),
        );
        const pairs = findReplacementsToCarry(removed, live, {
          removed: new Set(),
          arrived: new Set(arrived.map((row) => row.id)),
        });
        for (const pair of pairs) {
          expect(before.map((each) => each.removedId)).not.toContain(pair.removedId);
          expect(before.map((each) => each.replacementId)).not.toContain(pair.replacementId);
        }
      }),
    );
  });
});
