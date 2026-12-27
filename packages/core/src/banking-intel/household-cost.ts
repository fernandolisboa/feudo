import type { BankPricing } from "./bank-profile";

export type CardWaiver = BankPricing["card"]["waivers"][number];

export type WaiverStatus = CardWaiver & {
  met: boolean;
  applies: boolean;
  spendShortfallCentavos: number;
  investedShortfallCentavos: number;
  investedTotalCovers: boolean;
};

export type HouseholdBankCost = {
  discountPercent: number;
  annualCostCentavos: number;
  waivers: WaiverStatus[];
};

function shortfall(minimum: number | null, held: number): number {
  return minimum === null ? 0 : Math.max(0, minimum - held);
}

// Assumes the household puts all its card spend on this card, and counts for
// a waiver only what is already invested at the bank (ADR-0006 amendment
// 2026-12-27).
export function bankCostForHousehold(input: {
  card: Pick<BankPricing["card"], "annualFeeCentavos" | "waivers">;
  averageCardSpendCentavos: number;
  investedAtBankCentavos: number;
  investedTotalCentavos: number;
}): HouseholdBankCost {
  const statuses = input.card.waivers.map((waiver) => {
    const spendShortfallCentavos = shortfall(
      waiver.minMonthlySpendCentavos,
      input.averageCardSpendCentavos,
    );
    const investedShortfallCentavos = shortfall(
      waiver.minInvestedCentavos,
      input.investedAtBankCentavos,
    );
    return {
      ...waiver,
      met: spendShortfallCentavos === 0 && investedShortfallCentavos === 0,
      spendShortfallCentavos,
      investedShortfallCentavos,
      investedTotalCovers:
        waiver.minInvestedCentavos !== null &&
        input.investedTotalCentavos >= waiver.minInvestedCentavos,
    };
  });
  const discountPercent = statuses.reduce(
    (best, waiver) => (waiver.met ? Math.max(best, waiver.discountPercent) : best),
    0,
  );
  const applied = statuses.findIndex(
    (waiver) => waiver.met && waiver.discountPercent === discountPercent,
  );
  return {
    discountPercent,
    annualCostCentavos: Math.floor(
      (input.card.annualFeeCentavos * (100 - discountPercent) + 50) / 100,
    ),
    waivers: statuses.map((waiver, index) => ({ ...waiver, applies: index === applied })),
  };
}
