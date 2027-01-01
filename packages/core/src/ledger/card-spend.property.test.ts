import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { calculationStarts } from "./calculation-starts";
import { averageCardSpend, type CardSpendLine } from "./card-spend";
import { parseYearMonth, shiftYearMonth } from "./year-month";

const LAST = parseYearMonth("2026-11");

const EVERYTHING = calculationStarts({
  householdStart: null,
  ownStarts: new Map(),
  accounts: [],
});

const lineArb: fc.Arbitrary<CardSpendLine> = fc.record({
  accountId: fc.constant("card"),
  month: fc.integer({ min: -5, max: 0 }).map((back) => shiftYearMonth(LAST, back)),
  type: fc.constantFrom("debit" as const, "credit" as const),
  amountCentavos: fc.integer({ min: 0, max: 5_000_000 }),
  kind: fc.constantFrom("fixed" as const, "variable" as const, null),
  categoryId: fc.constantFrom("food" as const, "financial" as const, null),
  currency: fc.constantFrom("BRL", "USD"),
});

function monthlyTotals(lines: CardSpendLine[], months: readonly string[]): number[] {
  return months.map((month) => {
    const own = lines.filter((line) => line.month === month);
    const counted = own.filter(
      (line) => line.currency === "BRL" && line.categoryId !== "financial",
    );
    const net = counted.reduce((total, line) => {
      if (line.type === "debit") return total + line.amountCentavos;
      return line.kind === null ? total : total - line.amountCentavos;
    }, 0);
    return Math.max(0, net);
  });
}

describe("averageCardSpend properties", () => {
  it("does not depend on the order of the lines", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        expect(
          averageCardSpend({ month: LAST, starts: EVERYTHING, lines: [...lines].reverse() }),
        ).toEqual(averageCardSpend({ month: LAST, starts: EVERYTHING, lines }));
      }),
    );
  });

  it("stays between the smallest and the largest month it used", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        const result = averageCardSpend({ month: LAST, starts: EVERYTHING, lines });
        if (result === null) return;
        const totals = monthlyTotals(lines, result.monthsUsed);

        expect(result.averageCentavos).toBeGreaterThanOrEqual(Math.min(...totals));
        expect(result.averageCentavos).toBeLessThanOrEqual(Math.max(...totals));
        expect(Number.isInteger(result.averageCentavos)).toBe(true);
      }),
    );
  });
});
