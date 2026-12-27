import { describe, expect, it } from "vitest";

import {
  firstCompleteMonth,
  firstCountedMonth,
  isCounted,
  partialStartMonth,
} from "./analysis-start";

describe("isCounted", () => {
  it("counts every date when there is no start", () => {
    expect(isCounted("1999-01-01", null)).toBe(true);
  });

  it("counts the start day itself and every day after it", () => {
    expect(isCounted("2026-03-10", "2026-03-10")).toBe(true);
    expect(isCounted("2026-03-11", "2026-03-10")).toBe(true);
    expect(isCounted("2027-01-01", "2026-03-10")).toBe(true);
  });

  it("does not count a day before the start", () => {
    expect(isCounted("2026-03-09", "2026-03-10")).toBe(false);
    expect(isCounted("2025-12-31", "2026-01-01")).toBe(false);
  });
});

describe("firstCountedMonth", () => {
  it("is the start's own month", () => {
    expect(firstCountedMonth("2026-03-10")).toBe("2026-03");
    expect(firstCountedMonth("2026-03-31")).toBe("2026-03");
  });
});

describe("firstCompleteMonth", () => {
  it("is the start's own month when it starts on day 1", () => {
    expect(firstCompleteMonth("2026-05-01")).toBe("2026-05");
  });

  it("is the following month when it starts after day 1", () => {
    expect(firstCompleteMonth("2026-03-02")).toBe("2026-04");
    expect(firstCompleteMonth("2026-12-10")).toBe("2027-01");
  });
});

describe("partialStartMonth", () => {
  it("is the start's month when the start is after day 1", () => {
    expect(partialStartMonth("2026-03-10")).toBe("2026-03");
  });

  it("is null without a start or when the start is day 1", () => {
    expect(partialStartMonth(null)).toBeNull();
    expect(partialStartMonth("2026-05-01")).toBeNull();
  });
});
