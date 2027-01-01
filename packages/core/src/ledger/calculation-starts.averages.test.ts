import { describe, expect, it } from "vitest";

import { buildArcaSummary } from "../arca-summary/build";
import { calculationStarts } from "./calculation-starts";
import { averageCardSpend, type CardSpendLine } from "./card-spend";
import { averageIncome } from "./dashboard";
import { parseYearMonth, type YearMonth } from "./year-month";

const month = parseYearMonth;

// Ana and Bia count from the household's 14/07, Caio from 10/10, so his first
// complete month is November.
const STARTS = calculationStarts({
  householdStart: "2026-07-14",
  ownStarts: new Map([["caio", "2026-10-10"]]),
  accounts: ["ana", "bia", "caio"].map((person) => ({ id: person, peopleIds: [person] })),
});

const MONTHS = ["08", "09", "10", "11", "12"].map((value) => month(`2026-${value}`));

function monthly(accountId: string, centavosIn: (month: YearMonth) => number) {
  return MONTHS.map((value) => ({
    accountId,
    month: value,
    amountCentavos: centavosIn(value),
    currency: "BRL",
    categoryId: null,
  }));
}

const INCOMES = [
  ...monthly("ana", (value) => (value < "2026-11" ? 400_000 : 500_000)),
  ...monthly("bia", () => 300_000),
  ...monthly("caio", () => 200_000),
].map((line) => ({ ...line, kind: "income" as const, type: "credit" as const }));

const CARD_SPEND: CardSpendLine[] = [
  ...monthly("ana", () => 60_000),
  ...monthly("caio", () => 90_000),
].map((line) => ({ ...line, kind: "variable" as const, type: "debit" as const }));

const BEFORE_CAIO = month("2026-10");
const WITH_CAIO = month("2026-12");

describe("monthly averages with a calculation start per person", () => {
  it("leaves the newcomer's income out until he has a complete month", () => {
    expect(averageIncome({ month: BEFORE_CAIO, starts: STARTS, lines: INCOMES })).toEqual({
      averageCentavos: 700_000,
      monthsUsed: ["2026-08", "2026-09", "2026-10"],
      previousGroup: true,
    });
    expect(averageIncome({ month: WITH_CAIO, starts: STARTS, lines: INCOMES })).toEqual({
      averageCentavos: 1_000_000,
      monthsUsed: ["2026-11", "2026-12"],
      previousGroup: false,
    });
  });

  it("does the same with card spend", () => {
    expect(averageCardSpend({ month: BEFORE_CAIO, starts: STARTS, lines: CARD_SPEND })).toEqual({
      averageCentavos: 60_000,
      monthsUsed: ["2026-08", "2026-09", "2026-10"],
      previousGroup: true,
    });
    expect(averageCardSpend({ month: WITH_CAIO, starts: STARTS, lines: CARD_SPEND })).toEqual({
      averageCentavos: 150_000,
      monthsUsed: ["2026-11", "2026-12"],
      previousGroup: false,
    });
  });

  it("gives a newcomer's Arca summary no income while the basis is the previous group", () => {
    const summaryAt = (now: string) =>
      buildArcaSummary({
        accounts: [
          {
            id: "caio",
            type: "checking",
            productType: null,
            institutionName: "Banco Exemplo",
            name: "Conta corrente",
            balanceCentavos: 100_00,
            currency: "BRL",
            label: "individual",
            syncedAt: new Date(now),
            closedAt: null,
          },
        ],
        lines: INCOMES.map((line) => ({
          ...line,
          subcategory: { type: "product" as const, id: "income.salary" as const },
        })),
        now: new Date(now),
        timeZone: "America/Sao_Paulo",
        starts: STARTS,
      }).incomes;

    expect(summaryAt("2026-11-10T12:00:00.000Z")).toEqual([]);
    expect(summaryAt("2027-01-10T12:00:00.000Z")).toEqual([
      {
        category: "income.salary",
        monthlyAverageMinor: 200_000,
        currency: "BRL",
        months: ["2026-11", "2026-12"],
      },
    ]);
  });
});
