import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { averageIncome } from "../ledger/dashboard";
import { calculationStarts } from "../ledger/calculation-starts";
import { parseYearMonth } from "../ledger/year-month";
import { buildArcaSummary, type ArcaSummaryAccount, type ArcaSummaryIncomeLine } from "./build";
import { ARCA_INCOME_CATEGORIES, arcaSummarySchema } from "./schema";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const MONTHS = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

const OWN: ArcaSummaryAccount = {
  id: "own",
  type: "checking",
  productType: null,
  institutionName: "Banco Exemplo",
  name: "Conta corrente",
  balanceCentavos: 0,
  currency: "BRL",
  label: "individual",
  syncedAt: NOW,
  closedAt: null,
};

const lineArbitrary = (accountId: string): fc.Arbitrary<ArcaSummaryIncomeLine> =>
  fc.record({
    accountId: fc.constant(accountId),
    month: fc.constantFrom(...MONTHS).map(parseYearMonth),
    kind: fc.constant("income" as const),
    type: fc.constantFrom("credit" as const, "debit" as const),
    amountCentavos: fc.integer({ min: 1, max: 100_000_00 }),
    categoryId: fc.constant("income" as const),
    currency: fc.constantFrom("BRL", "USD"),
    subcategory: fc
      .constantFrom(...ARCA_INCOME_CATEGORIES)
      .map((id) => ({ type: "product" as const, id })),
  });

function build(lines: ArcaSummaryIncomeLine[]) {
  return buildArcaSummary({
    accounts: [OWN],
    lines,
    now: NOW,
    timeZone: "America/Sao_Paulo",
    starts: calculationStarts({ householdStart: null, ownStarts: new Map(), accounts: [] }),
  });
}

describe("buildArcaSummary (properties)", () => {
  it("always produces a document the schema accepts, unchanged by other accounts' lines", () => {
    fc.assert(
      fc.property(
        fc.array(lineArbitrary("own")),
        fc.array(lineArbitrary("partner")),
        (own, partner) => {
          const document = build(own);

          expect(arcaSummarySchema.safeParse(document).success).toBe(true);
          expect(build([...partner, ...own])).toEqual(document);
        },
      ),
    );
  });

  it("splits the total income average into categories, off by rounding alone", () => {
    const credits = fc.array(
      lineArbitrary("own").map((line) => ({ ...line, type: "credit" as const, currency: "BRL" })),
      { minLength: 1 },
    );
    fc.assert(
      fc.property(credits, (lines) => {
        const { incomes } = build(lines);
        const total = averageIncome({
          month: parseYearMonth("2026-11"),
          starts: calculationStarts({ householdStart: null, ownStarts: new Map(), accounts: [] }),
          lines,
        });
        const sum = incomes.reduce((acc, entry) => acc + entry.monthlyAverageMinor, 0);

        expect(Math.abs(sum - (total?.averageCentavos ?? 0))).toBeLessThanOrEqual(
          ARCA_INCOME_CATEGORIES.length / 2 + 1,
        );
        for (const entry of incomes) expect(entry.months).toEqual(total?.monthsUsed);
      }),
    );
  });
});
