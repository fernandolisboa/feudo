import { HOUSEHOLD_CURRENCY, roundHalfAwayFromZero } from "../money/money";
import { averagesBasis, linesInBasis, type CalculationStarts } from "./calculation-starts";
import { shiftYearMonth, type YearMonth } from "./year-month";

const WINDOW_MONTHS = 6;

export type MonthsAverage = {
  averageCentavos: number;
  monthsUsed: YearMonth[];
  previousGroup: boolean;
};

// Up to six complete months ending at `month`, which is over, from the first
// one that has the figure and never before the basis; a later month without it
// counts as zero.
export function completeMonthsAverage<
  Line extends { accountId: string; month: YearMonth; currency: string },
>(input: {
  month: YearMonth;
  starts: CalculationStarts;
  lines: readonly Line[];
  startsAt: (monthLines: readonly Line[]) => boolean;
  centavosOf: (monthLines: readonly Line[]) => number;
}): MonthsAverage | null {
  const basis = averagesBasis(input.starts, shiftYearMonth(input.month, 1));
  if (basis === null) return null;
  const lines = linesInBasis(input.starts, basis, input.lines).filter(
    (line) => line.currency === HOUSEHOLD_CURRENCY,
  );
  const linesOf = (month: YearMonth) => lines.filter((line) => line.month === month);
  const window = Array.from({ length: WINDOW_MONTHS }, (_, index) =>
    shiftYearMonth(input.month, index - (WINDOW_MONTHS - 1)),
  ).filter((month) => basis.firstMonth === null || month >= basis.firstMonth);
  const start = window.findIndex((month) => input.startsAt(linesOf(month)));
  if (start === -1) return null;

  const monthsUsed = window.slice(start);
  const sum = monthsUsed.reduce((total, month) => total + input.centavosOf(linesOf(month)), 0);
  return {
    averageCentavos: roundHalfAwayFromZero(sum / monthsUsed.length),
    monthsUsed,
    previousGroup: basis.previousGroup,
  };
}
