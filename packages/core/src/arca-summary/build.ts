import type { SubcategoryRef } from "../ledger/categories/taxonomy";
import { averageIncome, type DashboardLine } from "../ledger/dashboard";
import { firstCompleteMonth } from "../ledger/analysis-start";
import { netForKind } from "../ledger/totals";
import type { LedgerAccountType } from "../ledger/transfers/resolve-ledger";
import { lastClosedMonth, localDateOf, type YearMonth } from "../ledger/year-month";
import { HOUSEHOLD_CURRENCY, roundHalfAwayFromZero } from "../money/money";
import {
  ARCA_INCOME_CATEGORIES,
  ARCA_SUMMARY_FORMAT,
  ARCA_SUMMARY_VERSION,
  type ArcaIncome,
  type ArcaIncomeCategory,
  type ArcaPosition,
  type ArcaSummary,
} from "./schema";

export type ArcaSummaryAccount = {
  id: string;
  type: LedgerAccountType;
  productType: string | null;
  institutionName: string;
  name: string;
  balanceCentavos: number;
  currency: string;
  label: "individual" | "shared";
  syncedAt: Date;
  closedAt: Date | null;
};

export type ArcaSummaryIncomeLine = DashboardLine & {
  accountId: string;
  subcategory: SubcategoryRef | null;
};

// `accounts` are every account of the person in the household, closed and card
// ones included; `lines` may be the whole household's, resolved over all of it.
export type ArcaSummaryInput = {
  accounts: readonly ArcaSummaryAccount[];
  lines: readonly ArcaSummaryIncomeLine[];
  now: Date;
  timeZone: string;
  analysisStart: string | null;
};

function positionKind(type: LedgerAccountType): ArcaPosition["kind"] | null {
  switch (type) {
    case "checking":
    case "savings":
      return "cash";
    case "investment":
      return "investment";
    case "credit_card":
      return null;
  }
}

function buildPositions(accounts: readonly ArcaSummaryAccount[], timeZone: string): ArcaPosition[] {
  return accounts
    .flatMap((account) => {
      const kind = positionKind(account.type);
      if (kind === null || account.closedAt !== null || account.balanceCentavos < 0) return [];
      return [
        {
          reference: account.id,
          kind,
          productType: account.productType,
          institution: account.institutionName,
          name: account.name,
          balanceMinor: account.balanceCentavos,
          currency: account.currency,
          readOn: localDateOf(account.syncedAt, timeZone),
          joint: account.label === "shared",
        },
      ];
    })
    .sort(
      (a, b) =>
        a.institution.localeCompare(b.institution) ||
        a.name.localeCompare(b.name) ||
        a.reference.localeCompare(b.reference),
    );
}

function incomeCategoryOf(subcategory: SubcategoryRef | null): ArcaIncomeCategory {
  const match = ARCA_INCOME_CATEGORIES.find(
    (category) => subcategory?.type === "product" && subcategory.id === category,
  );
  return match ?? "income.other";
}

function buildIncomes(
  lines: readonly ArcaSummaryIncomeLine[],
  month: YearMonth,
  firstMonth: YearMonth | null,
): ArcaIncome[] {
  const counted = lines.filter((line) => line.currency === HOUSEHOLD_CURRENCY);
  const total = averageIncome({ month, firstMonth, lines: counted });
  if (total === null) return [];

  const months = new Set(total.monthsUsed);
  return ARCA_INCOME_CATEGORIES.flatMap((category) => {
    const inCategory = counted.filter(
      (line) => months.has(line.month) && incomeCategoryOf(line.subcategory) === category,
    );
    const monthlyAverageMinor = roundHalfAwayFromZero(
      netForKind(inCategory, "income", "credit") / total.monthsUsed.length,
    );
    if (monthlyAverageMinor <= 0) return [];
    return [
      { category, monthlyAverageMinor, currency: HOUSEHOLD_CURRENCY, months: total.monthsUsed },
    ];
  });
}

export function buildArcaSummary(input: ArcaSummaryInput): ArcaSummary {
  const own = new Set(input.accounts.map((account) => account.id));
  return {
    format: ARCA_SUMMARY_FORMAT,
    version: ARCA_SUMMARY_VERSION,
    generatedAt: input.now.toISOString(),
    positions: buildPositions(input.accounts, input.timeZone),
    incomes: buildIncomes(
      input.lines.filter((line) => own.has(line.accountId)),
      lastClosedMonth(input.now, input.timeZone),
      input.analysisStart === null ? null : firstCompleteMonth(input.analysisStart),
    ),
  };
}
