import {
  averageCardSpend,
  firstCompleteMonth,
  shiftYearMonth,
  yearMonthOf,
  type AverageCardSpend,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import {
  readHouseholdDashboardLines,
  toDashboardLines,
  type DashboardReadSettings,
} from "./dashboard-lines";

export type CardSpendClock = DashboardReadSettings & { now: Date };

export async function getHouseholdCardSpend(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone, analysisStart }: CardSpendClock,
): Promise<AverageCardSpend | null> {
  const month = shiftYearMonth(yearMonthOf(now, timeZone), -1);
  const { kinds, rows } = await readHouseholdDashboardLines(db, scope, month, {
    timeZone,
    analysisStart,
  });
  // A confirmed link joins two transactions of one account, so dropping every
  // offset-linked card row drops both legs, even one outside the window.
  const cardRows = rows.filter(
    (row) => row.accountType === "credit_card" && row.link?.kind !== "offset",
  );
  return averageCardSpend({
    month,
    firstMonth: analysisStart === null ? null : firstCompleteMonth(analysisStart),
    lines: toDashboardLines(cardRows, kinds),
  });
}
