import { describe, expect, it } from "vitest";

import example from "./feudo-arca-summary-v1.example.json" with { type: "json" };
import { restrictArcaSummary, type ArcaSummaryAllowed } from "./restrict";
import { arcaSummarySchema } from "./schema";

const full = arcaSummarySchema.parse(example);

const ALL: ArcaSummaryAllowed = { cash: true, investments: true, incomes: true, names: true };

describe("restrictArcaSummary", () => {
  it("returns the same document when everything is allowed", () => {
    expect(restrictArcaSummary(full, ALL)).toEqual(full);
  });

  it("drops cash positions without cash", () => {
    const restricted = restrictArcaSummary(full, { ...ALL, cash: false });

    expect(restricted.positions.map((position) => position.kind)).toEqual(["investment"]);
    expect(restricted.incomes).toEqual(full.incomes);
  });

  it("drops investment positions without investments", () => {
    const restricted = restrictArcaSummary(full, { ...ALL, investments: false });

    expect(restricted.positions.map((position) => position.kind)).toEqual(["cash", "cash"]);
  });

  it("empties the incomes without incomes", () => {
    const restricted = restrictArcaSummary(full, { ...ALL, incomes: false });

    expect(restricted.incomes).toEqual([]);
    expect(restricted.positions).toEqual(full.positions);
  });

  it("nulls both names and orders by reference, not by the hidden names", () => {
    const reversed = { ...full, positions: [...full.positions].reverse() };

    const restricted = restrictArcaSummary(reversed, { ...ALL, names: false });

    expect(restricted.positions).toEqual(
      full.positions
        .map((position) => ({ ...position, institution: null, name: null }))
        .sort((a, b) => a.reference.localeCompare(b.reference)),
    );
    expect(arcaSummarySchema.parse(restricted)).toEqual(restricted);
  });

  it("leaves the input untouched", () => {
    const copy = arcaSummarySchema.parse(example);

    restrictArcaSummary(full, { cash: false, investments: false, incomes: false, names: false });

    expect(full).toEqual(copy);
  });
});
