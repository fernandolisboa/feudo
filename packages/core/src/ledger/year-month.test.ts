import { describe, expect, it } from "vitest";

import {
  InvalidIsoDateError,
  InvalidYearMonthError,
  calendarDaysBetween,
  formatShortMonth,
  formatYearMonth,
  isoDateToUtcMidnight,
  isYearMonth,
  lastClosedMonth,
  localDateOf,
  monthsOfYear,
  padDayRange,
  parseYearMonth,
  shiftIsoDate,
  shiftYearMonth,
  yearMonthDayRange,
  yearMonthOf,
  yearOf,
} from "./year-month";

const INVALID_ISO_DATES = ["2026-9-28", "2026/09/28", "not-a-date", "", "2026-02-31", "2026-13-01"];

describe("parseYearMonth", () => {
  it("accepts a zero-padded YYYY-MM", () => {
    expect(parseYearMonth("2026-09")).toBe("2026-09");
  });

  it.each(["2026-9", "2026-13", "2026-00", "202609", "2026-09-01", ""])("rejects %j", (value) => {
    expect(() => parseYearMonth(value)).toThrow(InvalidYearMonthError);
  });
});

describe("isYearMonth", () => {
  it("agrees with parseYearMonth without throwing", () => {
    expect(isYearMonth("2026-09")).toBe(true);
    expect(isYearMonth("2026-9")).toBe(false);
  });
});

describe("yearMonthOf", () => {
  it("reads the month in the given time zone, not in UTC", () => {
    const instant = new Date("2026-10-01T01:30:00.000Z");

    expect(yearMonthOf(instant, "UTC")).toBe("2026-10");
    expect(yearMonthOf(instant, "America/Sao_Paulo")).toBe("2026-09");
  });
});

describe("lastClosedMonth", () => {
  it("is the month before the one in progress in the given time zone", () => {
    const instant = new Date("2026-01-01T01:30:00.000Z");

    expect(lastClosedMonth(instant, "UTC")).toBe("2025-12");
    expect(lastClosedMonth(instant, "America/Sao_Paulo")).toBe("2025-11");
  });
});

describe("localDateOf", () => {
  it("reads the calendar day in the given time zone, not in UTC", () => {
    const instant = new Date("2026-10-01T01:30:00.000Z");

    expect(localDateOf(instant, "UTC")).toBe("2026-10-01");
    expect(localDateOf(instant, "America/Sao_Paulo")).toBe("2026-09-30");
  });

  it("rolls a 23:30 local transaction on the last day of the month into that day, not the next", () => {
    const pixAt2330SaoPauloOn31August = new Date("2026-09-01T02:30:00.000Z");

    expect(localDateOf(pixAt2330SaoPauloOn31August, "America/Sao_Paulo")).toBe("2026-08-31");
  });

  it("agrees with the UTC prefix for a zone east of UTC", () => {
    const instant = new Date("2026-03-14T22:15:00.000Z");

    expect(localDateOf(instant, "Asia/Tokyo")).toBe("2026-03-15");
  });

  it("does not observe daylight saving in São Paulo", () => {
    const nearMidnightInJanuary = new Date("2026-01-01T02:59:00.000Z");
    const nearMidnightInJuly = new Date("2026-07-01T02:59:00.000Z");

    expect(localDateOf(nearMidnightInJanuary, "America/Sao_Paulo")).toBe("2025-12-31");
    expect(localDateOf(nearMidnightInJuly, "America/Sao_Paulo")).toBe("2026-06-30");
  });
});

describe("shiftYearMonth", () => {
  it("moves forward and backward across year boundaries", () => {
    expect(shiftYearMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftYearMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftYearMonth("2026-09", -12)).toBe("2025-09");
    expect(shiftYearMonth("2026-09", 0)).toBe("2026-09");
  });
});

describe("yearMonthDayRange", () => {
  it("spans the first to the last calendar day, leap years included", () => {
    expect(yearMonthDayRange("2026-09")).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(yearMonthDayRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(yearMonthDayRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
});

describe("formatYearMonth", () => {
  it("formats in Brazilian Portuguese", () => {
    expect(formatYearMonth("2026-09")).toBe("setembro de 2026");
    expect(formatYearMonth("2027-01")).toBe("janeiro de 2027");
  });
});

describe("formatShortMonth", () => {
  it("abbreviates the month in Brazilian Portuguese without the trailing period", () => {
    expect(formatShortMonth("2026-09")).toBe("set");
    expect(formatShortMonth("2026-02")).toBe("fev");
    expect(formatShortMonth("2026-05")).toBe("mai");
  });
});

describe("monthsOfYear", () => {
  it("lists January through December of the year in order", () => {
    const months = monthsOfYear(2026);

    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2026-01");
    expect(months[9]).toBe("2026-10");
    expect(months[11]).toBe("2026-12");
  });
});

describe("yearOf", () => {
  it("reads the calendar year of a month", () => {
    expect(yearOf("2026-10")).toBe(2026);
    expect(yearOf("1970-01")).toBe(1970);
  });
});

describe("shiftIsoDate", () => {
  it("moves forward and backward across month and year boundaries", () => {
    expect(shiftIsoDate("2026-09-28", 3)).toBe("2026-10-01");
    expect(shiftIsoDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftIsoDate("2026-09-28", 0)).toBe("2026-09-28");
  });

  it.each(INVALID_ISO_DATES)("throws InvalidIsoDateError for %j", (value) => {
    expect(() => shiftIsoDate(value, 1)).toThrow(InvalidIsoDateError);
  });
});

describe("isoDateToUtcMidnight", () => {
  it("round-trips through toISOString for a real calendar day", () => {
    const time = isoDateToUtcMidnight("2026-09-28");
    expect(new Date(time).toISOString().slice(0, 10)).toBe("2026-09-28");
  });

  it.each(INVALID_ISO_DATES)(
    "throws InvalidIsoDateError for %j instead of rolling over to a nearby real date",
    (value) => {
      expect(() => isoDateToUtcMidnight(value)).toThrow(InvalidIsoDateError);
    },
  );
});

describe("calendarDaysBetween", () => {
  it("is symmetric and counts whole days", () => {
    expect(calendarDaysBetween("2026-09-25", "2026-09-29")).toBe(4);
    expect(calendarDaysBetween("2026-09-29", "2026-09-25")).toBe(4);
    expect(calendarDaysBetween("2026-09-25", "2026-09-25")).toBe(0);
  });
});

describe("padDayRange", () => {
  it("extends both ends of the range by the given number of calendar days", () => {
    expect(padDayRange({ from: "2026-09-01", to: "2026-09-30" }, 7)).toEqual({
      from: "2026-08-25",
      to: "2026-10-07",
    });
  });

  it("crosses a year boundary", () => {
    expect(padDayRange({ from: "2026-12-28", to: "2026-12-31" }, 7)).toEqual({
      from: "2026-12-21",
      to: "2027-01-07",
    });
  });

  it("does nothing when padded by zero days", () => {
    expect(padDayRange({ from: "2026-09-01", to: "2026-09-30" }, 0)).toEqual({
      from: "2026-09-01",
      to: "2026-09-30",
    });
  });
});
