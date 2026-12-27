import { roundHalfAwayFromZero } from "../money/money";
import { shiftYearMonth, type YearMonth } from "./year-month";

const WINDOW_MONTHS = 6;

export type MonthsAverage = { averageCentavos: number; monthsUsed: YearMonth[] };

// Up to six complete months ending at `month`, from the first one that has the
// figure and never before `firstMonth`; a later month without it counts as zero.
export function completeMonthsAverage(input: {
  month: YearMonth;
  firstMonth: YearMonth | null;
  startsAt: (month: YearMonth) => boolean;
  centavosOf: (month: YearMonth) => number;
}): MonthsAverage | null {
  const window = Array.from({ length: WINDOW_MONTHS }, (_, index) =>
    shiftYearMonth(input.month, index - (WINDOW_MONTHS - 1)),
  ).filter((month) => input.firstMonth === null || month >= input.firstMonth);
  const start = window.findIndex((month) => input.startsAt(month));
  if (start === -1) return null;

  const monthsUsed = window.slice(start);
  const sum = monthsUsed.reduce((total, month) => total + input.centavosOf(month), 0);
  return { averageCentavos: roundHalfAwayFromZero(sum / monthsUsed.length), monthsUsed };
}
