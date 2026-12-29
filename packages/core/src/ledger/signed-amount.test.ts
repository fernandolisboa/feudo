import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { signedAmountCentavos } from "./signed-amount";

describe("signedAmountCentavos", () => {
  it("shows a card purchase, stored positive with type debit, as money out", () => {
    expect(signedAmountCentavos({ type: "debit", amountCentavos: 4990 })).toBe(-4990);
  });

  it("keeps a bank debit stored negative as money out", () => {
    expect(signedAmountCentavos({ type: "debit", amountCentavos: -4990 })).toBe(-4990);
  });

  it("shows a credit as money in, whatever the stored sign", () => {
    expect(signedAmountCentavos({ type: "credit", amountCentavos: 4990 })).toBe(4990);
    expect(signedAmountCentavos({ type: "credit", amountCentavos: -4990 })).toBe(4990);
  });

  it("never returns a negative zero", () => {
    expect(Object.is(signedAmountCentavos({ type: "debit", amountCentavos: 0 }), 0)).toBe(true);
  });

  it("takes its sign from the type alone and keeps the magnitude", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("debit" as const, "credit" as const),
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        (type, amountCentavos) => {
          const signed = signedAmountCentavos({ type, amountCentavos });
          expect(Math.abs(signed)).toBe(Math.abs(amountCentavos));
          expect(type === "debit" ? signed <= 0 : signed >= 0).toBe(true);
          expect(signedAmountCentavos({ type, amountCentavos: signed })).toBe(signed);
        },
      ),
    );
  });
});
