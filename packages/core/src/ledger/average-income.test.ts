import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { averageIncome, buildLedgerDashboard, type DashboardLine } from "./dashboard";
import { parseYearMonth, shiftYearMonth } from "./year-month";

const LAST = parseYearMonth("2026-11");

function line(month: string, amountCentavos: number, overrides: Partial<DashboardLine> = {}) {
  return {
    month: parseYearMonth(month),
    kind: "income",
    type: "credit",
    amountCentavos,
    categoryId: null,
    currency: "BRL",
    ...overrides,
  } satisfies DashboardLine;
}

describe("averageIncome", () => {
  it("averages from the first month with income to the last closed one, empty months included", () => {
    const lines = [line("2026-09", 900_00), line("2026-11", 300_00), line("2026-12", 999_00)];

    expect(averageIncome({ month: LAST, firstMonth: null, lines })).toEqual({
      averageCentavos: 400_00,
      monthsUsed: ["2026-09", "2026-10", "2026-11"],
    });
  });

  it("looks at six months at most", () => {
    const lines = [line("2026-05", 9_999_00), line("2026-06", 600_00)];

    expect(averageIncome({ month: LAST, firstMonth: null, lines })?.averageCentavos).toBe(100_00);
  });

  it("never reads before the first complete month of the analysis start", () => {
    const lines = [line("2026-10", 5_000_00), line("2026-11", 100_00)];

    expect(averageIncome({ month: LAST, firstMonth: parseYearMonth("2026-11"), lines })).toEqual({
      averageCentavos: 100_00,
      monthsUsed: ["2026-11"],
    });
    expect(averageIncome({ month: LAST, firstMonth: parseYearMonth("2026-12"), lines })).toBeNull();
  });

  it("is null without income, ignoring other kinds and other currencies", () => {
    const lines = [
      line("2026-11", 100_00, { kind: "transfer" }),
      line("2026-11", 100_00, { kind: null }),
      line("2026-11", 100_00, { currency: "USD" }),
    ];

    expect(averageIncome({ month: LAST, firstMonth: null, lines })).toBeNull();
  });

  it("is the mean of the income the dashboard shows for each month used", () => {
    const arbitraryLine = fc.record({
      offset: fc.integer({ min: -8, max: 1 }),
      amountCentavos: fc.integer({ min: 1, max: 100_000_000 }),
      kind: fc.constantFrom("income" as const, "fixed" as const, "transfer" as const, null),
      type: fc.constantFrom("credit" as const, "debit" as const),
    });
    fc.assert(
      fc.property(fc.array(arbitraryLine, { maxLength: 30 }), (entries) => {
        const lines = entries.map(({ offset, ...rest }) =>
          line(shiftYearMonth(LAST, offset), rest.amountCentavos, {
            kind: rest.kind,
            type: rest.type,
          }),
        );
        const result = averageIncome({ month: LAST, firstMonth: null, lines });
        if (result === null) return;
        const sum = result.monthsUsed.reduce(
          (total, month) =>
            total +
            buildLedgerDashboard({ month, lines, analysisStart: null }).totals.incomeCentavos,
          0,
        );
        expect(Number.isInteger(result.averageCentavos)).toBe(true);
        expect(
          Math.abs(result.averageCentavos * result.monthsUsed.length - sum),
        ).toBeLessThanOrEqual(result.monthsUsed.length / 2);
      }),
    );
  });
});
