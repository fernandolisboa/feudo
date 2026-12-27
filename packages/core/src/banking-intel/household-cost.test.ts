import { describe, expect, it } from "vitest";

import { bankCostForHousehold, type CardWaiver } from "./household-cost";

const HALF_BY_SPEND: CardWaiver = {
  minMonthlySpendCentavos: 4_000_00,
  minInvestedCentavos: null,
  discountPercent: 50,
};
const FREE_BY_SPEND: CardWaiver = {
  minMonthlySpendCentavos: 8_000_00,
  minInvestedCentavos: null,
  discountPercent: 100,
};
const FREE_BY_INVESTED: CardWaiver = {
  minMonthlySpendCentavos: null,
  minInvestedCentavos: 50_000_00,
  discountPercent: 100,
};
const FREE_WITH_BOTH: CardWaiver = {
  minMonthlySpendCentavos: 8_000_00,
  minInvestedCentavos: 50_000_00,
  discountPercent: 100,
};

function cost(
  waivers: CardWaiver[],
  household: Partial<{ spend: number; atBank: number; total: number; fee: number }> = {},
) {
  const { spend = 0, atBank = 0, total = atBank, fee = 828_00 } = household;
  return bankCostForHousehold({
    card: { annualFeeCentavos: fee, waivers },
    averageCardSpendCentavos: spend,
    investedAtBankCentavos: atBank,
    investedTotalCentavos: total,
  });
}

describe("bankCostForHousehold", () => {
  it("charges the full fee and says how far each waiver is", () => {
    expect(cost([FREE_BY_SPEND, FREE_BY_INVESTED], { spend: 6_379_00, total: 38_700_00 })).toEqual({
      discountPercent: 0,
      annualCostCentavos: 828_00,
      waivers: [
        {
          ...FREE_BY_SPEND,
          met: false,
          applies: false,
          spendShortfallCentavos: 1_621_00,
          investedShortfallCentavos: 0,
          investedTotalCovers: false,
        },
        {
          ...FREE_BY_INVESTED,
          met: false,
          applies: false,
          spendShortfallCentavos: 0,
          investedShortfallCentavos: 50_000_00,
          investedTotalCovers: false,
        },
      ],
    });
  });

  it("applies the best met waiver and never adds discounts up", () => {
    const half = cost([HALF_BY_SPEND, FREE_BY_SPEND], { spend: 4_000_00 });
    expect([half.discountPercent, half.annualCostCentavos]).toEqual([50, 414_00]);

    const both = cost(
      [HALF_BY_SPEND, { ...HALF_BY_SPEND, minMonthlySpendCentavos: 1_00 }, FREE_BY_SPEND],
      { spend: 4_000_00 },
    );
    expect(both.discountPercent).toBe(50);
    expect(cost([HALF_BY_SPEND, FREE_BY_SPEND], { spend: 8_000_00 }).annualCostCentavos).toBe(0);
  });

  it("marks exactly the first waiver that gives the applied discount, or none", () => {
    const applies = (waivers: CardWaiver[], spend: number) =>
      cost(waivers, { spend }).waivers.map((waiver) => waiver.applies);

    expect(applies([HALF_BY_SPEND, FREE_BY_SPEND], 3_999_99)).toEqual([false, false]);
    expect(applies([HALF_BY_SPEND, FREE_BY_SPEND], 4_000_00)).toEqual([true, false]);
    expect(applies([HALF_BY_SPEND, FREE_BY_SPEND], 8_000_00)).toEqual([false, true]);
    expect(applies([FREE_BY_SPEND, { ...FREE_BY_SPEND }], 8_000_00)).toEqual([true, false]);
  });

  it("counts for a waiver only what is already invested at the bank, noting what the total covers", () => {
    const [waiver] = cost([FREE_BY_INVESTED], { atBank: 10_000_00, total: 60_000_00 }).waivers;

    expect(waiver).toMatchObject({
      met: false,
      investedShortfallCentavos: 40_000_00,
      investedTotalCovers: true,
    });
  });

  it("needs both minimums when a waiver has both", () => {
    expect(cost([FREE_WITH_BOTH], { spend: 8_000_00 }).discountPercent).toBe(0);
    expect(cost([FREE_WITH_BOTH], { atBank: 50_000_00 }).discountPercent).toBe(0);
    expect(cost([FREE_WITH_BOTH], { spend: 8_000_00, atBank: 50_000_00 }).discountPercent).toBe(
      100,
    );
  });

  it("rounds the cost half up to the centavo", () => {
    expect(cost([HALF_BY_SPEND], { spend: 4_000_00, fee: 101 }).annualCostCentavos).toBe(51);
  });

  it("charges the full fee when the card has no waiver", () => {
    expect(cost([], { spend: 1_000_000_00 }).annualCostCentavos).toBe(828_00);
  });
});
