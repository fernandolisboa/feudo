import { describe, expect, it } from "vitest";

import { calculationStarts } from "./calculation-starts";
import { averageCardSpend, type CardSpendLine } from "./card-spend";
import { parseYearMonth } from "./year-month";

const month = parseYearMonth;

function debit(
  yearMonth: string,
  amountCentavos: number,
  extra: Partial<CardSpendLine> = {},
): CardSpendLine {
  return {
    accountId: "card",
    month: month(yearMonth),
    type: "debit",
    amountCentavos,
    kind: "variable",
    categoryId: "food",
    currency: "BRL",
    ...extra,
  };
}

function credit(
  yearMonth: string,
  amountCentavos: number,
  extra: Partial<CardSpendLine> = {},
): CardSpendLine {
  return debit(yearMonth, amountCentavos, { type: "credit", ...extra });
}

function average(lines: CardSpendLine[], firstMonth: string | null = null) {
  return averageCardSpend({
    month: month("2026-11"),
    starts: calculationStarts({
      householdStart: firstMonth === null ? null : `${month(firstMonth)}-01`,
      ownStarts: new Map(),
      accounts: [],
    }),
    lines,
  });
}

describe("averageCardSpend", () => {
  it("averages the months from the first with a debit to the last complete one", () => {
    expect(average([debit("2026-10", 100_00), debit("2026-11", 200_00)])).toEqual({
      averageCentavos: 150_00,
      monthsUsed: [month("2026-10"), month("2026-11")],
      previousGroup: false,
    });
  });

  it("counts a month without spend in between or after as zero", () => {
    expect(average([debit("2026-09", 90_00)])).toEqual({
      averageCentavos: 30_00,
      monthsUsed: [month("2026-09"), month("2026-10"), month("2026-11")],
      previousGroup: false,
    });
  });

  it("looks only at the six months ending at the given one", () => {
    const result = average([
      debit("2026-05", 999_00),
      debit("2026-06", 60_00),
      debit("2026-12", 999_00),
    ]);

    expect(result?.monthsUsed[0]).toBe(month("2026-06"));
    expect(result?.averageCentavos).toBe(10_00);
  });

  it("never looks before the first month it is allowed to", () => {
    expect(average([debit("2026-09", 900_00), debit("2026-11", 100_00)], "2026-10")).toEqual({
      averageCentavos: 100_00,
      monthsUsed: [month("2026-11")],
      previousGroup: false,
    });
  });

  it("is null when no month has a counted debit", () => {
    expect(average([])).toBeNull();
    expect(average([credit("2026-11", 10_00)])).toBeNull();
    expect(average([debit("2026-11", 10_00, { categoryId: "financial" })])).toBeNull();
    expect(average([debit("2026-11", 10_00, { currency: "USD" })])).toBeNull();
  });

  it("counts a debit whatever its kind, uncategorized or passed through", () => {
    const lines = [
      debit("2026-11", 10_00, { kind: null, categoryId: null }),
      debit("2026-11", 20_00, { kind: "transfer" }),
      debit("2026-11", -30_00, { kind: "fixed" }),
    ];

    expect(average(lines)?.averageCentavos).toBe(60_00);
  });

  it("leaves interest and fees out", () => {
    const lines = [debit("2026-11", 100_00), debit("2026-11", 7_00, { categoryId: "financial" })];

    expect(average(lines)?.averageCentavos).toBe(100_00);
  });

  it("subtracts a categorized refund", () => {
    const lines = [
      debit("2026-11", 100_00),
      credit("2026-11", 30_00),
      credit("2026-11", 10_00, { kind: "fixed" }),
    ];

    expect(average(lines)?.averageCentavos).toBe(60_00);
  });

  it("ignores a bill payment, an unknown credit and a refunded fee", () => {
    const lines = [
      debit("2026-11", 100_00),
      credit("2026-11", 500_00, { kind: null, categoryId: null }),
      credit("2026-11", 500_00, { kind: "transfer" }),
      credit("2026-11", 5_00, { categoryId: "financial" }),
    ];

    expect(average(lines)?.averageCentavos).toBe(100_00);
  });

  it("never lets a month go below zero", () => {
    const lines = [debit("2026-10", 100_00), credit("2026-11", 40_00)];

    expect(average(lines)?.averageCentavos).toBe(50_00);
  });

  it("rounds half away from zero", () => {
    expect(average([debit("2026-10", 1), debit("2026-11", 2)])?.averageCentavos).toBe(2);
  });
});
