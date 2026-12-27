import {
  averageCardSpend,
  averageIncome,
  firstCompleteMonth,
  shiftYearMonth,
  yearMonthOf,
  type AverageCardSpend,
  type AverageIncome,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import {
  readHouseholdDashboardLines,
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
  const month = shiftYearMonth(yearMonthOf(now, timeZone), -1);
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
