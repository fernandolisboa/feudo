import {
  averageCardSpend,
  averageIncome,
  averagesBasis,
  lastClosedMonth,
  shiftYearMonth,
  type ArcaSummaryIncomeLine,
  type AverageCardSpend,
  type AverageIncome,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import type { HouseholdStarts } from "./calculation-starts";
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
  hasCompleteMonth: boolean;
};

export async function getHouseholdAverages(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone }: AveragesClock,
): Promise<HouseholdAverages> {
  const month = lastClosedMonth(now, timeZone);
  const { kinds, rows, lines, starts } = await readHouseholdDashboardLines(db, scope, month, {
    timeZone,
  });
  // A confirmed link joins two transactions of one account, so dropping every
  // offset-linked card row drops both legs, even one outside the window.
  const cardRows = rows.filter(
    (row) => row.accountType === "credit_card" && row.link?.kind !== "offset",
  );
  return {
    income: averageIncome({ month, starts, lines }),
    cardSpend: averageCardSpend({ month, starts, lines: toDashboardLines(cardRows, kinds) }),
    hasCompleteMonth: averagesBasis(starts, shiftYearMonth(month, 1)) !== null,
  };
}

export async function getHouseholdIncomeLines(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone }: AveragesClock,
): Promise<{ lines: ArcaSummaryIncomeLine[]; starts: HouseholdStarts }> {
  const { kinds, rows, starts } = await readHouseholdDashboardLines(
    db,
    scope,
    lastClosedMonth(now, timeZone),
    { timeZone },
  );
  return {
    lines: rows.map((row) => ({
      ...toDashboardLine(row, kinds),
      subcategory: row.categorization?.subcategory ?? null,
    })),
    starts,
  };
}
