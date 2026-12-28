import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { restrictArcaSummary } from "./restrict";
import { ARCA_INCOME_CATEGORIES, arcaSummarySchema, type ArcaSummary } from "./schema";

const hidden = fc.uuid().map((id) => `hidden-${id}`);

const position = fc.record({
  reference: fc.uuid(),
  kind: fc.constantFrom("cash" as const, "investment" as const),
  productType: fc.constantFrom(null, "CDB"),
  institution: hidden,
  name: hidden,
  balanceMinor: fc.nat(),
  currency: fc.constantFrom("BRL", "USD"),
  readOn: fc.constant("2026-12-10"),
  joint: fc.boolean(),
});

const summary: fc.Arbitrary<ArcaSummary> = fc.record({
  format: fc.constant("feudo-arca-summary" as const),
  version: fc.constant(1 as const),
  generatedAt: fc.constant("2026-12-10T12:00:00.000Z"),
  positions: fc.array(position),
  incomes: fc.array(
    fc.record({
      category: fc.constantFrom(...ARCA_INCOME_CATEGORIES),
      monthlyAverageMinor: fc.integer({ min: 1, max: 1_000_000_00 }),
      currency: fc.constant("BRL" as const),
      months: fc.constant(["2026-11"]),
    }),
  ),
});

const allowed = fc.record({
  cash: fc.boolean(),
  investments: fc.boolean(),
  incomes: fc.boolean(),
  names: fc.boolean(),
});

describe("restrictArcaSummary (properties)", () => {
  it("keeps the document valid and lets nothing hidden through", () => {
    fc.assert(
      fc.property(summary, allowed, (document, scope) => {
        const restricted = restrictArcaSummary(document, scope);
        const json = JSON.stringify(restricted);

        expect(arcaSummarySchema.safeParse(restricted).success).toBe(true);
        const kept = document.positions.filter((entry) =>
          entry.kind === "cash" ? scope.cash : scope.investments,
        );
        expect(restricted.positions.map((entry) => entry.reference).sort()).toEqual(
          kept.map((entry) => entry.reference).sort(),
        );
        expect(restricted.incomes).toEqual(scope.incomes ? document.incomes : []);
        for (const entry of document.positions) {
          const visible = scope.names && kept.includes(entry);
          expect(json.includes(entry.institution ?? "")).toBe(visible);
          expect(json.includes(entry.name ?? "")).toBe(visible);
        }
      }),
    );
  });
});
