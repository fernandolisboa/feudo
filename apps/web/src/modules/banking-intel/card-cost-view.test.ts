import { describe, expect, it, vi } from "vitest";
import { parseYearMonth, type BankComparison, type BankScore } from "@feudo/core";

const profiles = vi.hoisted(() => new Map<string, unknown>());

vi.mock("./bank-profiles", () => ({
  referenceProfileOf: (institutionId: string) => profiles.get(institutionId),
}));
vi.mock("./service", () => ({ getHouseholdBalances: vi.fn() }));
vi.mock("@/modules/ledger", () => ({ getHouseholdAverages: vi.fn() }));

import { buildCardCostView, cardCostLine, type HouseholdFigures } from "./card-cost-view";

function pricing(
  annualFeeCentavos: number,
  waivers: [number | null, number | null, number][],
  monthlyFeeCentavos: number | null = 16_10,
) {
  return {
    pricing: {
      basicPackage: monthlyFeeCentavos === null ? null : { monthlyFeeCentavos },
      card: {
        name: "Cartão Exemplo",
        annualFeeCentavos,
        waivers: waivers.map(([minMonthlySpendCentavos, minInvestedCentavos, discountPercent]) => ({
          minMonthlySpendCentavos,
          minInvestedCentavos,
          discountPercent,
        })),
      },
    },
  };
}

profiles.set(
  "itau",
  pricing(960_00, [
    [8_000_00, null, 100],
    [null, 50_000_00, 100],
  ]),
);
profiles.set(
  "caixa",
  pricing(828_00, [
    [4_000_00, null, 50],
    [8_000_00, null, 100],
  ]),
);
profiles.set("sicoob", pricing(708_00, [], null));
profiles.set("nubank", {});

function score(institutionId: string, unmet: BankScore["unmetRequirements"] = []): BankScore {
  return {
    institutionId,
    score: 60,
    reviewedAt: "2026-12-27",
    missingEvidence: [],
    unmetRequirements: unmet,
  };
}

const comparison: BankComparison = {
  baseline: "current",
  reviewed: [
    score("itau"),
    score("nubank"),
    score("caixa"),
    score("sicoob"),
    score("inter", ["joint"]),
  ],
  current: [score("caixa")],
  candidates: [],
  noneMeetsRequirements: false,
};

function figures(
  spend: HouseholdFigures["cardSpend"] = {
    averageCentavos: 6_379_00,
    monthsUsed: ["2026-08", "2026-09", "2026-10", "2026-11"].map(parseYearMonth),
    previousGroup: false,
  },
): HouseholdFigures {
  return {
    income: null,
    cardSpend: spend,
    hasCompleteMonth: true,
    checkingCentavos: 0,
    savings: {
      totalCentavos: 38_700_00,
      accountCount: 2,
      byInstitution: new Map([["caixa", 38_700_00]]),
    },
  };
}

function plain(value: unknown): string {
  return JSON.stringify(value).replaceAll("\u00a0", " ");
}

describe("buildCardCostView", () => {
  it("lists the banks that pass the filter cheapest first, the unpriced one last", () => {
    const view = buildCardCostView(comparison, figures());

    expect(view.rows.map((row) => [row.institutionId, plain(row.costLabel), row.inUse])).toEqual([
      ["caixa", '"R$ 414,00"', true],
      ["sicoob", '"R$ 708,00"', false],
      ["itau", '"R$ 960,00"', false],
      ["nubank", '"—"', false],
    ]);
    expect(view.rows[3]?.cardName).toBe("não levantado");
  });

  it("says in plain words what waives each card, which one applies and what is missing", () => {
    const [caixa, sicoob, itau] = buildCardCostView(comparison, figures()).rows;

    expect(plain(caixa?.waivers)).toBe(
      plain([
        { text: "Metade com R$ 4.000 por mês no cartão", applies: true, note: null },
        {
          text: "De graça com R$ 8.000 por mês no cartão",
          applies: false,
          note: "faltam R$ 1.621 por mês",
        },
      ]),
    );
    expect(plain(caixa?.fullFeeLabel)).toBe('"anuidade cheia R$ 828,00"');
    expect(plain(itau?.waivers[1])).toBe(
      plain({
        text: "De graça com R$ 50.000 investidos no banco",
        applies: false,
        note: "vocês têm R$ 38.700 no total",
      }),
    );
    expect(itau?.fullFeeLabel).toBeNull();
    expect(plain(itau?.packageLabel)).toBe('"R$ 16,10 por mês"');
    expect(sicoob?.packageLabel).toBe("varia por cooperativa");
  });

  it("says the money can be moved when the household's total covers an investment waiver", () => {
    const own = figures();
    own.savings = { ...own.savings, totalCentavos: 60_000_00 };

    const itau = buildCardCostView(comparison, own).rows.find(
      (row) => row.institutionId === "itau",
    );

    expect(plain(itau?.waivers[1]?.note)).toBe('"vocês têm R$ 60.000 no total, dá para levar"');
  });

  it("shows no cost and keeps score order without an average spend", () => {
    const view = buildCardCostView(comparison, figures(null));

    expect(view.rows.map((row) => row.institutionId)).toEqual([
      "itau",
      "caixa",
      "sicoob",
      "nubank",
    ]);
    expect(view.rows.map((row) => row.costLabel)).toEqual(["—", "—", "—", "—"]);
    expect(view.rows[1]?.waivers[0]?.note).toBeNull();
    expect(view.spendTile).toEqual({
      label: "Gasto médio no cartão",
      value: "—",
      meta: "nenhum gasto no cartão nos meses completos",
    });
  });

  it("names the months behind the average and the accounts behind the savings", () => {
    const view = buildCardCostView(comparison, figures());

    expect(view.spendTile.meta).toBe("média de agosto a novembro de 2026");
    expect(plain(view.spendTile.value)).toBe('"R$ 6.379,00"');
    expect(view.savingsTile.meta).toBe("em 2 contas");
    expect(plain(view.savingsTile.value)).toBe('"R$ 38.700,00"');
  });

  it("names both years when the months span two", () => {
    const view = buildCardCostView(
      comparison,
      figures({
        averageCentavos: 1,
        monthsUsed: ["2026-12", "2027-01"].map(parseYearMonth),
        previousGroup: false,
      }),
    );

    expect(view.spendTile.meta).toBe("média de dezembro de 2026 a janeiro de 2027");
  });

  it("says when the average is still the previous group's", () => {
    const view = buildCardCostView(
      comparison,
      figures({
        averageCentavos: 1,
        monthsUsed: ["2026-08", "2026-09"].map(parseYearMonth),
        previousGroup: true,
      }),
    );

    expect(view.spendTile.meta).toBe(
      "média de agosto a setembro de 2026 · ainda do grupo anterior",
    );
  });
});

describe("cardCostLine", () => {
  it("states the yearly cost when known, and nothing otherwise", () => {
    expect(plain(cardCostLine("caixa", figures()))).toBe('"Cartão: R$ 414,00 por ano para vocês"');
    expect(cardCostLine("caixa", figures(null))).toBeNull();
    expect(cardCostLine("nubank", figures())).toBeNull();
  });
});
