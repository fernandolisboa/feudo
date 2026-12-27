import {
  averageCardSpend,
  firstCompleteMonth,
  shiftYearMonth,
  yearMonthOf,
  type AverageCardSpend,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import { readHouseholdDashboardLines, type DashboardReadSettings } from "./dashboard-lines";

export async function getHouseholdCardSpend(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone, analysisStart }: DashboardReadSettings & { now: Date },
): Promise<AverageCardSpend | null> {
  const month = shiftYearMonth(yearMonthOf(now, timeZone), -1);
  const { rows, lines } = await readHouseholdDashboardLines(db, scope, month, {
    timeZone,
    analysisStart,
  });
  return averageCardSpend({
    month,
    firstMonth: analysisStart === null ? null : firstCompleteMonth(analysisStart),
    lines: lines.filter((_, index) => rows[index]?.accountType === "credit_card"),
  });
}
