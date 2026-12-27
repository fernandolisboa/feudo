import { averageCardSpend, shiftYearMonth, yearMonthOf, type AverageCardSpend } from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";
import type { Database } from "@/platform/db/client";

import { readHouseholdDashboardLines } from "./dashboard-lines";

export async function getHouseholdCardSpend(
  db: Database,
  scope: HouseholdScope,
  { now, timeZone }: { now: Date; timeZone: string },
): Promise<AverageCardSpend | null> {
  const month = shiftYearMonth(yearMonthOf(now, timeZone), -1);
  const { rows, lines } = await readHouseholdDashboardLines(db, scope, month, timeZone);
  return averageCardSpend({
    month,
    firstMonth: null,
    lines: lines.filter((_, index) => rows[index]?.accountType === "credit_card"),
  });
}
