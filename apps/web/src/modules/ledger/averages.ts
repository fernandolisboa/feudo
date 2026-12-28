import {
  averageCardSpend,
  averageIncome,
  firstCompleteMonth,
  lastClosedMonth,
  type ArcaSummaryIncomeLine,
  type AverageCardSpend,
  type AverageIncome,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import {
  readHouseholdDashboardLines,
  toDashboardLine,
  toDashboardLines,
  type DashboardReadSettings,
} from "./dashboard-lines";

export type AveragesClock = DashboardReadSettings & { now: Date };

export type HouseholdAverages = {
  income: AverageIncome | null;
  cardSpend: AverageCardSpend | null;
};

export async function getHouseholdAverages(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone, analysisStart }: AveragesClock,
): Promise<HouseholdAverages> {
  const month = lastClosedMonth(now, timeZone);
  const { kinds, rows, lines } = await readHouseholdDashboardLines(db, scope, month, {
    timeZone,
    analysisStart,
  });
  const firstMonth = analysisStart === null ? null : firstCompleteMonth(analysisStart);
  // A confirmed link joins two transactions of one account, so dropping every
  // offset-linked card row drops both legs, even one outside the window.
  const cardRows = rows.filter(
    (row) => row.accountType === "credit_card" && row.link?.kind !== "offset",
  );
  return {
    income: averageIncome({ month, firstMonth, lines }),
    cardSpend: averageCardSpend({ month, firstMonth, lines: toDashboardLines(cardRows, kinds) }),
  };
}

// The rows behind the income average, each still carrying its account and
// subcategory, over the same window (ADR-0015).
export async function getHouseholdIncomeLines(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone, analysisStart }: AveragesClock,
): Promise<ArcaSummaryIncomeLine[]> {
  const { kinds, rows } = await readHouseholdDashboardLines(
    db,
    scope,
    lastClosedMonth(now, timeZone),
    { timeZone, analysisStart },
  );
  return rows.map((row) => ({
    ...toDashboardLine(row, kinds),
    accountId: row.accountId,
    subcategory: row.categorization?.subcategory ?? null,
  }));
}
