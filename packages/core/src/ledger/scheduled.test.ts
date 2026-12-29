import { describe, expect, it } from "vitest";

import { isScheduled, splitScheduled, summarizeScheduled } from "./scheduled";

describe("isScheduled", () => {
  it("is true only for a day after today", () => {
    expect(isScheduled("2026-10-14", "2026-10-13")).toBe(true);
    expect(isScheduled("2026-10-13", "2026-10-13")).toBe(false);
    expect(isScheduled("2026-10-12", "2026-10-13")).toBe(false);
  });
});

describe("splitScheduled", () => {
  it("separates the rows dated after today from the ones that already happened", () => {
    const rows = [{ date: "2026-10-28" }, { date: "2026-10-13" }, { date: "2026-10-01" }];

    expect(splitScheduled(rows, "2026-10-13")).toEqual({
      posted: [{ date: "2026-10-13" }, { date: "2026-10-01" }],
      scheduled: [{ date: "2026-10-28" }],
    });
  });
});

describe("summarizeScheduled", () => {
  it("counts money going out and coming in apart, whatever the stored sign", () => {
    expect(
      summarizeScheduled([
        { kind: "variable", type: "debit", amountCentavos: 4990 },
        { kind: "fixed", type: "debit", amountCentavos: -10000 },
        { kind: null, type: "debit", amountCentavos: 10 },
        { kind: "income", type: "credit", amountCentavos: 500000 },
      ]),
    ).toEqual({ count: 4, outgoingCentavos: 15000, incomingCentavos: 500000 });
  });

  it("leaves internal transfers out, as every total does", () => {
    expect(
      summarizeScheduled([{ kind: "transfer", type: "debit", amountCentavos: 900000 }]),
    ).toEqual({ count: 0, outgoingCentavos: 0, incomingCentavos: 0 });
  });
});
