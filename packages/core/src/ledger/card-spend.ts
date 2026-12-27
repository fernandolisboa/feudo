import { HOUSEHOLD_CURRENCY } from "../money/money";
import type { Kind, ProductCategoryId, TransactionDirection } from "./categories/taxonomy";
import { completeMonthsAverage, type MonthsAverage } from "./months-average";
import type { YearMonth } from "./year-month";

export type CardSpendLine = {
  month: YearMonth;
  type: TransactionDirection;
  amountCentavos: number;
  kind: Kind | null;
  categoryId: ProductCategoryId | null;
  currency: string;
};

export type AverageCardSpend = MonthsAverage;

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

export function averageCardSpend(input: {
  month: YearMonth;
  firstMonth: YearMonth | null;
  lines: readonly CardSpendLine[];
}): AverageCardSpend | null {
  const lines = input.lines.filter((line) => line.currency === HOUSEHOLD_CURRENCY);
  return completeMonthsAverage({
    month: input.month,
    firstMonth: input.firstMonth,
    startsAt: (month) => lines.some((line) => line.month === month && isCountedDebit(line)),
    centavosOf: (month) => monthSpend(lines.filter((line) => line.month === month)),
  });
}
