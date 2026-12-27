import { HOUSEHOLD_CURRENCY, roundHalfAwayFromZero } from "../money/money";
import type { Kind, ProductCategoryId, TransactionDirection } from "./categories/taxonomy";
import { shiftYearMonth, type YearMonth } from "./year-month";

const WINDOW_MONTHS = 6;

export type CardSpendLine = {
  month: YearMonth;
  type: TransactionDirection;
  amountCentavos: number;
  kind: Kind | null;
  categoryId: ProductCategoryId | null;
  currency: string;
};

export type AverageCardSpend = { averageCentavos: number; monthsUsed: YearMonth[] };

// Interest and fees are what banks leave out of the spend that waives a fee.
function isSpendCategory(line: CardSpendLine): boolean {
  return line.categoryId !== "financial";
}

function isCountedDebit(line: CardSpendLine): boolean {
  return line.type === "debit" && isSpendCategory(line);
}

// A card credit that is not a categorized refund is a bill payment or unknown.
function isRefund(line: CardSpendLine): boolean {
  return (
    line.type === "credit" &&
    (line.kind === "fixed" || line.kind === "variable") &&
    isSpendCategory(line)
  );
}

function monthSpend(lines: readonly CardSpendLine[]): number {
  let total = 0;
  for (const line of lines) {
    const magnitude = Math.abs(line.amountCentavos);
    if (isCountedDebit(line)) total += magnitude;
    else if (isRefund(line)) total -= magnitude;
  }
  return Math.max(0, total);
}

// The mean monthly card spend over the six months ending at `month`, from the
// first of them with a debit and never before `firstMonth`; later months
// without spend count as zero.
export function averageCardSpend(input: {
  month: YearMonth;
  firstMonth: YearMonth | null;
  lines: readonly CardSpendLine[];
}): AverageCardSpend | null {
  const lines = input.lines.filter((line) => line.currency === HOUSEHOLD_CURRENCY);
  const window = Array.from({ length: WINDOW_MONTHS }, (_, index) =>
    shiftYearMonth(input.month, index - (WINDOW_MONTHS - 1)),
  ).filter((month) => input.firstMonth === null || month >= input.firstMonth);
  const start = window.findIndex((month) =>
    lines.some((line) => line.month === month && isCountedDebit(line)),
  );
  if (start === -1) return null;

  const monthsUsed = window.slice(start);
  const sum = monthsUsed.reduce(
    (total, month) => total + monthSpend(lines.filter((line) => line.month === month)),
    0,
  );
  return { averageCentavos: roundHalfAwayFromZero(sum / monthsUsed.length), monthsUsed };
}
