import { describe, expect, it } from "vitest";

import type { HouseholdSubcategory, SubcategoryRef } from "../ledger/categories/taxonomy";
import { PRODUCT_SUBCATEGORIES } from "../ledger/categories/taxonomy";
import { calculationStarts } from "../ledger/calculation-starts";
import { parseYearMonth } from "../ledger/year-month";
import {
  buildArcaSummary,
  type ArcaSummaryAccount,
  type ArcaSummaryIncomeLine,
  type ArcaSummaryInput,
} from "./build";
import example from "./feudo-arca-summary-v1.example.json" with { type: "json" };
import exampleWithoutNames from "./feudo-arca-summary-v1.no-names.example.json" with { type: "json" };
import { restrictArcaSummary } from "./restrict";
import { ARCA_INCOME_CATEGORIES, arcaSummarySchema } from "./schema";

const NOW = new Date("2026-12-10T12:00:00.000Z");

function account(overrides: Partial<ArcaSummaryAccount> = {}): ArcaSummaryAccount {
  return {
    id: "checking",
    type: "checking",
    productType: null,
    institutionName: "Banco Exemplo",
    name: "Conta corrente",
    balanceCentavos: 100_00,
    currency: "BRL",
    label: "individual",
    syncedAt: NOW,
    closedAt: null,
    ...overrides,
  };
}

function product(id: (typeof PRODUCT_SUBCATEGORIES)[number]["id"]): SubcategoryRef {
  return { type: "product", id };
}

function income(
  month: string,
  amountCentavos: number,
  overrides: Partial<ArcaSummaryIncomeLine> = {},
): ArcaSummaryIncomeLine {
  return {
    accountId: "checking",
    month: parseYearMonth(month),
    kind: "income",
    type: "credit",
    amountCentavos,
    categoryId: "income",
    currency: "BRL",
    subcategory: product("income.salary"),
    ...overrides,
  };
}

function startingOn(householdStart: string | null) {
  return calculationStarts({ householdStart, ownStarts: new Map(), accounts: [] });
}

function build(input: Partial<ArcaSummaryInput> = {}) {
  return buildArcaSummary({
    accounts: [account()],
    lines: [],
    now: NOW,
    timeZone: "America/Sao_Paulo",
    starts: startingOn(null),
    ...input,
  });
}

function averages(input: Partial<ArcaSummaryInput>) {
  return build(input).incomes.map((entry) => [entry.category, entry.monthlyAverageMinor]);
}

describe("buildArcaSummary", () => {
  it("builds exactly the committed example document from synthetic inputs", () => {
    const yields = {
      accountId: "example-account-investment",
      subcategory: product("income.yields"),
    };
    const salary = { accountId: "example-account-joint" };

    const document = build({
      accounts: [
        account({
          id: "example-account-usd",
          institutionName: "Conta Global Exemplo",
          name: "Conta em dólar",
          balanceCentavos: 1_250_00,
          currency: "USD",
        }),
        account({
          id: "example-account-joint",
          name: "Conta conjunta",
          balanceCentavos: 8_450_00,
          label: "shared",
          syncedAt: new Date("2026-12-10T01:30:00.000Z"),
        }),
        account({
          id: "example-account-investment",
          type: "investment",
          productType: "CDB",
          name: "CDB liquidez diária",
          balanceCentavos: 42_000_00,
        }),
        account({ id: "example-account-card", type: "credit_card", name: "Cartão" }),
        account({ id: "example-account-closed", balanceCentavos: 0, closedAt: NOW }),
        account({ id: "example-account-overdrawn", balanceCentavos: -50_00 }),
      ],
      lines: [
        income("2026-09", 9_000_00, salary),
        income("2026-10", 9_000_00, salary),
        income("2026-11", 9_600_00, salary),
        income("2026-09", 150_00, yields),
        income("2026-11", 250_01, yields),
        income("2026-12", 9_999_00, salary),
        income("2026-11", 7_777_00, { accountId: "someone-elses-account" }),
      ],
    });

    expect(document).toEqual(example);
    expect(arcaSummarySchema.parse(example)).toEqual(example);
    expect(
      restrictArcaSummary(document, {
        cash: true,
        investments: true,
        incomes: true,
        names: false,
      }),
    ).toEqual(exampleWithoutNames);
    expect(arcaSummarySchema.parse(exampleWithoutNames)).toEqual(exampleWithoutNames);
  });

  describe("positions", () => {
    it("maps checking and savings to cash and investments to investment", () => {
      const document = build({
        accounts: [
          account({ id: "a", name: "A", type: "checking" }),
          account({ id: "b", name: "B", type: "savings" }),
          account({ id: "c", name: "C", type: "investment" }),
        ],
      });

      expect(document.positions.map((position) => position.kind)).toEqual([
        "cash",
        "cash",
        "investment",
      ]);
    });

    it("leaves out credit cards, closed accounts and negative balances, keeping zero", () => {
      const document = build({
        accounts: [
          account({ id: "card", type: "credit_card" }),
          account({ id: "closed", closedAt: NOW }),
          account({ id: "negative", balanceCentavos: -1 }),
          account({ id: "empty", balanceCentavos: 0 }),
        ],
      });

      expect(document.positions.map((position) => position.reference)).toEqual(["empty"]);
    });

    it("orders by institution, then name, then reference, whatever order they arrive in", () => {
      const accounts = [
        account({ id: "3", institutionName: "B", name: "A" }),
        account({ id: "2", institutionName: "A", name: "B" }),
        account({ id: "1b", institutionName: "A", name: "A" }),
        account({ id: "1a", institutionName: "A", name: "A" }),
      ];

      for (const input of [accounts, [...accounts].reverse()]) {
        expect(build({ accounts: input }).positions.map((entry) => entry.reference)).toEqual([
          "1a",
          "1b",
          "2",
          "3",
        ]);
      }
    });

    it("dates each balance in the household's time zone", () => {
      const synced = account({ syncedAt: new Date("2026-12-01T02:00:00.000Z") });

      expect(build({ accounts: [synced] }).positions[0]?.readOn).toBe("2026-11-30");
      expect(build({ accounts: [synced], timeZone: "UTC" }).positions[0]?.readOn).toBe(
        "2026-12-01",
      );
    });
  });

  describe("incomes", () => {
    it("is empty without any income", () => {
      expect(build().incomes).toEqual([]);
    });

    it("counts income on the person's closed and card accounts, never on anyone else's", () => {
      expect(
        averages({
          accounts: [
            account({ id: "closed", closedAt: NOW }),
            account({ id: "card", type: "credit_card" }),
          ],
          lines: [
            income("2026-11", 100_00, { accountId: "closed" }),
            income("2026-11", 10_00, { accountId: "card" }),
            income("2026-11", 999_00, { accountId: "partner" }),
          ],
        }),
      ).toEqual([["income.salary", 110_00]]);
    });

    it("divides every category by the same months, those the total income average uses", () => {
      const document = build({
        lines: [
          income("2026-09", 300_00),
          income("2026-11", 90_00, { subcategory: product("income.benefits") }),
        ],
      });

      expect(document.incomes).toEqual([
        {
          category: "income.salary",
          monthlyAverageMinor: 100_00,
          currency: "BRL",
          months: ["2026-09", "2026-10", "2026-11"],
        },
        {
          category: "income.benefits",
          monthlyAverageMinor: 30_00,
          currency: "BRL",
          months: ["2026-09", "2026-10", "2026-11"],
        },
      ]);
    });

    it("subtracts a reversal and omits a category left at zero or below", () => {
      expect(
        averages({
          lines: [
            income("2026-11", 500_00),
            income("2026-11", -100_00, { type: "debit" }),
            income("2026-11", 50_00, { subcategory: product("income.benefits") }),
            income("2026-11", -50_00, { type: "debit", subcategory: product("income.benefits") }),
            income("2026-11", -20_00, { type: "debit", subcategory: product("income.yields") }),
          ],
        }),
      ).toEqual([["income.salary", 400_00]]);
    });

    it("omits a category whose average rounds to zero", () => {
      expect(
        averages({
          lines: [
            income("2026-09", 100_00),
            income("2026-11", 1, { subcategory: product("income.yields") }),
          ],
        }),
      ).toEqual([["income.salary", 33_33]]);
    });

    it("sends any other subcategory that counts as income as income.other", () => {
      const own: HouseholdSubcategory = {
        id: "own",
        categoryId: "income",
        name: "Aulas",
        kind: "income",
      };

      expect(
        averages({
          lines: [
            income("2026-11", 100_00, { subcategory: { type: "household", id: own.id } }),
            income("2026-11", 20_00, { subcategory: product("other.gifts") }),
            income("2026-11", 3_00, { subcategory: product("income.other") }),
            income("2026-11", 4_00, { subcategory: null }),
          ],
        }),
      ).toEqual([["income.other", 127_00]]);
    });

    it("counts only rows that resolve to income, in the household currency", () => {
      expect(
        averages({
          lines: [
            income("2026-11", 100_00),
            income("2026-11", 200_00, { kind: "transfer" }),
            income("2026-11", 300_00, { kind: null }),
            income("2026-11", 400_00, { currency: "USD" }),
          ],
        }),
      ).toEqual([["income.salary", 100_00]]);
    });

    it("orders categories as the taxonomy does", () => {
      const lines = [...ARCA_INCOME_CATEGORIES]
        .reverse()
        .map((id) => income("2026-11", 1_00, { subcategory: product(id) }));

      expect(build({ lines }).incomes.map((entry) => entry.category)).toEqual(
        ARCA_INCOME_CATEGORIES,
      );
    });

    it("uses only months complete since the analysis start", () => {
      const lines = [income("2026-10", 5_000_00), income("2026-11", 100_00)];

      expect(build({ lines, starts: startingOn("2026-10-02") }).incomes).toEqual([
        {
          category: "income.salary",
          monthlyAverageMinor: 100_00,
          currency: "BRL",
          months: ["2026-11"],
        },
      ]);
    });

    it("takes the last closed month from the household's time zone", () => {
      const lines = [income("2026-11", 100_00)];
      const now = new Date("2026-12-01T02:00:00.000Z");

      expect(build({ lines, now }).incomes).toEqual([]);
      expect(build({ lines, now, timeZone: "UTC" }).incomes).toHaveLength(1);
    });
  });
});

describe("arcaSummarySchema", () => {
  it("names every income subcategory of the taxonomy, in its order", () => {
    expect(ARCA_INCOME_CATEGORIES).toEqual(
      PRODUCT_SUBCATEGORIES.filter((entry) => entry.categoryId === "income").map(
        (entry) => entry.id,
      ),
    );
  });

  it.each([
    ["an extra key", { ...example, transactions: [] }],
    [
      "an extra key in a position",
      { ...example, positions: [{ ...example.positions[0], description: "PIX" }] },
    ],
    ["another version", { ...example, version: 2 }],
    [
      "a negative balance",
      { ...example, positions: [{ ...example.positions[0], balanceMinor: -1 }] },
    ],
    [
      "a zero average",
      { ...example, incomes: [{ ...example.incomes[0], monthlyAverageMinor: 0 }] },
    ],
    ["no months", { ...example, incomes: [{ ...example.incomes[0], months: [] }] }],
  ])("refuses %s", (_name, document) => {
    expect(arcaSummarySchema.safeParse(document).success).toBe(false);
  });
});
