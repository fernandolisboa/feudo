import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { firstCompleteMonth, firstCountedMonth, isCounted } from "./analysis-start";
import { shiftIsoDate, shiftYearMonth, yearMonthDayRange } from "./year-month";

const dateArb = fc.integer({ min: 0, max: 20_000 }).map((days) => shiftIsoDate("2000-01-01", days));

describe("analysis start properties", () => {
  it("keeps counting every later day once a day is counted", () => {
    fc.assert(
      fc.property(dateArb, dateArb, fc.nat({ max: 400 }), (date, start, later) => {
        if (isCounted(date, start)) {
          expect(isCounted(shiftIsoDate(date, later), start)).toBe(true);
        }
      }),
    );
  });

  it("counts every day of the first complete month and not the whole of an earlier one", () => {
    fc.assert(
      fc.property(dateArb, (start) => {
        const complete = firstCompleteMonth(start);
        expect(isCounted(yearMonthDayRange(complete).from, start)).toBe(true);
        const before = yearMonthDayRange(shiftYearMonth(complete, -1));
        expect(isCounted(before.from, start)).toBe(false);
      }),
    );
  });

  it("puts the first complete month at or one after the first counted month", () => {
    fc.assert(
      fc.property(dateArb, (start) => {
        const counted = firstCountedMonth(start);
        expect([counted, shiftYearMonth(counted, 1)]).toContain(firstCompleteMonth(start));
      }),
    );
  });
});
