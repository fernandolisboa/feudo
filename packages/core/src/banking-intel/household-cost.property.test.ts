import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { bankCostForHousehold, type CardWaiver } from "./household-cost";

const amountArb = fc.integer({ min: 0, max: 100_000_000 });
const minimumArb = fc.integer({ min: 1, max: 100_000_000 });
const discountArb = fc.integer({ min: 1, max: 100 });

const waiverArb: fc.Arbitrary<CardWaiver> = fc.oneof(
  fc.record({
    minMonthlySpendCentavos: minimumArb,
    minInvestedCentavos: fc.constant(null),
    discountPercent: discountArb,
  }),
  fc.record({
    minMonthlySpendCentavos: fc.constant(null),
    minInvestedCentavos: minimumArb,
    discountPercent: discountArb,
  }),
  fc.record({
    minMonthlySpendCentavos: minimumArb,
    minInvestedCentavos: minimumArb,
    discountPercent: discountArb,
  }),
);

const cardArb = fc.record({
  annualFeeCentavos: amountArb,
  waivers: fc.array(waiverArb, { maxLength: 4 }),
});

describe("bankCostForHousehold properties", () => {
  it("costs between nothing and the full fee, and a waiver is met iff nothing is short", () => {
    fc.assert(
      fc.property(cardArb, amountArb, amountArb, (card, spend, invested) => {
        const result = bankCostForHousehold({
          card,
          averageCardSpendCentavos: spend,
          investedAtBankCentavos: invested,
          investedTotalCentavos: invested,
        });

        expect(Number.isInteger(result.annualCostCentavos)).toBe(true);
        expect(result.annualCostCentavos).toBeGreaterThanOrEqual(0);
        expect(result.annualCostCentavos).toBeLessThanOrEqual(card.annualFeeCentavos);
        for (const waiver of result.waivers) {
          expect(waiver.met).toBe(
            waiver.spendShortfallCentavos === 0 && waiver.investedShortfallCentavos === 0,
          );
        }
      }),
    );
  });

  it("never costs more when the spend or the investment rises", () => {
    fc.assert(
      fc.property(
        cardArb,
        amountArb,
        amountArb,
        amountArb,
        amountArb,
        (card, spend, invested, moreSpend, moreInvested) => {
          const before = bankCostForHousehold({
            card,
            averageCardSpendCentavos: spend,
            investedAtBankCentavos: invested,
            investedTotalCentavos: invested,
          });
          const after = bankCostForHousehold({
            card,
            averageCardSpendCentavos: spend + moreSpend,
            investedAtBankCentavos: invested + moreInvested,
            investedTotalCentavos: invested + moreInvested,
          });

          expect(after.annualCostCentavos).toBeLessThanOrEqual(before.annualCostCentavos);
        },
      ),
    );
  });
});
