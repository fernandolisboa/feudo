import { describe, expect, it } from "vitest";

import { calendarDateSchema } from "./calendar-date";

describe("calendarDateSchema", () => {
  it("accepts a real day from 2000 on", () => {
    expect(calendarDateSchema.safeParse("2000-01-01").success).toBe(true);
    expect(calendarDateSchema.safeParse("2028-02-29").success).toBe(true);
  });

  it.each(["", "1999-12-31", "2026-02-29", "2026-13-01", "10/03/2026", "2026-03-10T00:00:00Z"])(
    "refuses %s",
    (value) => {
      expect(calendarDateSchema.safeParse(value).success).toBe(false);
    },
  );
});
