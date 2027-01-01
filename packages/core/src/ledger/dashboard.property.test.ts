import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { firstCompleteMonth } from "./analysis-start";
import { averageFixedCost, buildLedgerDashboard, type AccountLine } from "./dashboard";
import { calculationStarts } from "./calculation-starts";
import {
  KINDS,
  PRODUCT_CATEGORY_IDS,
  type Kind,
  type ProductCategoryId,
} from "./categories/taxonomy";
import { parseYearMonth, shiftYearMonth } from "./year-month";

const MONTH = parseYearMonth("2026-06");

const monthOffsetArb = fc
  .integer({ min: -6, max: 0 })
  .map((offset) => shiftYearMonth(MONTH, offset));

function since(householdStart: string | null) {
  return calculationStarts({ householdStart, ownStarts: new Map(), accounts: [] });
}

const lineArb: fc.Arbitrary<AccountLine> = fc.record({
  accountId: fc.constantFrom("checking", "savings"),
  month: monthOffsetArb,
  kind: fc.constantFrom<Kind | null>(...KINDS, null),
  type: fc.constantFrom<"credit" | "debit">("credit", "debit"),
  amountCentavos: fc.integer({ min: 1, max: 1_000_000_00 }),
  categoryId: fc.constantFrom<ProductCategoryId | null>(...PRODUCT_CATEGORY_IDS, null),
  currency: fc.constant("BRL"),
});

function shuffle<T>(items: readonly T[], seed: number): T[] {
  const copy = [...items];
  let state = seed;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    const swapIndex = state % (index + 1);
    const current = copy[index];
    const swapped = copy[swapIndex];
    if (current === undefined || swapped === undefined) continue;
    copy[index] = swapped;
    copy[swapIndex] = current;
  }
  return copy;
}

describe("buildLedgerDashboard property tests", () => {
  it("keeps spendingCentavos equal to fixedCentavos plus variableCentavos", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        const result = buildLedgerDashboard({ starts: since(null), month: MONTH, lines });
        expect(result.totals.spendingCentavos).toBe(
          result.totals.fixedCentavos + result.totals.variableCentavos,
        );
      }),
    );
  });

  it("does not depend on the order lines are given in", () => {
    fc.assert(
      fc.property(fc.array(lineArb), fc.integer(), (lines, seed) => {
        const shuffled = shuffle(lines, seed);
        expect(
          buildLedgerDashboard({ starts: since(null), month: MONTH, lines: shuffled }),
        ).toEqual(buildLedgerDashboard({ starts: since(null), month: MONTH, lines }));
      }),
    );
  });

  it("matches the series' last point to the month's own totals", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        const result = buildLedgerDashboard({ starts: since(null), month: MONTH, lines });
        const lastPoint = result.series[result.series.length - 1];
        expect(lastPoint).toEqual({
          month: MONTH,
          incomeCentavos: result.totals.incomeCentavos,
          spendingCentavos: result.totals.spendingCentavos,
        });
      }),
    );
  });

  it("gives a savings rate that is zero only when the rounded difference is zero, and agrees in sign otherwise", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        const result = buildLedgerDashboard({ starts: since(null), month: MONTH, lines });
        const { incomeCentavos, spendingCentavos } = result.totals;
        if (incomeCentavos <= 0) {
          expect(result.savingsRateBasisPoints).toBeNull();
          return;
        }
        const net = incomeCentavos - spendingCentavos;
        const rate = result.savingsRateBasisPoints as number;
        if (rate === 0) {
          // roundHalfAwayFromZero((net * 10000) / income) rounds to zero
          // only when the unrounded value's magnitude is under half a unit.
          expect(Math.abs(net) * 20000).toBeLessThan(incomeCentavos);
        } else {
          expect(Math.sign(rate)).toBe(Math.sign(net));
        }
      }),
    );
  });

  it("keeps the average fixed cost within the range of the months it uses", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        const result = buildLedgerDashboard({ starts: since(null), month: MONTH, lines });
        if (result.averageFixedCost === null) return;

        const { monthsUsed, averageCentavos } = result.averageFixedCost;
        const monthlyFixed = monthsUsed.map((usedMonth) =>
          lines
            .filter((line) => line.month === usedMonth && line.kind === "fixed")
            .reduce(
              (total, line) =>
                total + (line.type === "debit" ? line.amountCentavos : -line.amountCentavos),
              0,
            ),
        );
        expect(averageCentavos).toBeGreaterThanOrEqual(Math.min(...monthlyFixed));
        expect(averageCentavos).toBeLessThanOrEqual(Math.max(...monthlyFixed));
      }),
    );
  });
});

describe("analysis start properties", () => {
  const startArb = fc
    .record({ offset: fc.integer({ min: -12, max: 0 }), day: fc.integer({ min: 1, max: 28 }) })
    .map(({ offset, day }) => `${shiftYearMonth(MONTH, offset)}-${String(day).padStart(2, "0")}`);

  it("changes nothing when the start is older than every line and window", () => {
    fc.assert(
      fc.property(fc.array(lineArb), (lines) => {
        expect(buildLedgerDashboard({ month: MONTH, lines, starts: since("2000-01-01") })).toEqual({
          ...buildLedgerDashboard({ month: MONTH, lines, starts: since(null) }),
          averagesBasis: { start: "2000-01-01", firstMonth: "2000-01", previousGroup: false },
        });
      }),
    );
  });

  it("ignores any line of a month before the first counted one", () => {
    fc.assert(
      fc.property(fc.array(lineArb), startArb, (lines, analysisStart) => {
        const counted = lines.filter((line) => line.month >= analysisStart.slice(0, 7));
        const starts = since(analysisStart);
        expect(buildLedgerDashboard({ month: MONTH, lines, starts })).toEqual(
          buildLedgerDashboard({ month: MONTH, lines: counted, starts }),
        );
      }),
    );
  });

  it("never averages a month before the first complete one", () => {
    fc.assert(
      fc.property(fc.array(lineArb), startArb, (lines, analysisStart) => {
        const { months } = averageFixedCost({
          month: MONTH,
          lines,
          starts: since(analysisStart),
        });
        for (const entry of months) {
          expect(entry.month >= firstCompleteMonth(analysisStart)).toBe(true);
        }
      }),
    );
  });
});
