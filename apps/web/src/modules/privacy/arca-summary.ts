import { buildArcaSummary, type ArcaSummary } from "@feudo/core";

import {
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  householdScope,
  type HouseholdSession,
} from "@/modules/households";
import { getHouseholdIncomeLines } from "@/modules/ledger";
import { getOwnHouseholdAccounts } from "@/modules/sync";

import { getDb } from "@/platform/db/client";

// The income lines are the whole household's, so transfers and links resolve
// over all of it; core keeps only those on the person's own accounts.
export async function buildArcaSummaryDocument(
  session: HouseholdSession,
  now: Date,
): Promise<ArcaSummary> {
  const db = getDb();
  const scope = householdScope(session);
  const settings = await getHouseholdSettings(scope, db);
  const clock = {
    now,
    timeZone: settings?.timeZone ?? DEFAULT_TIME_ZONE,
    analysisStart: settings?.analysisStart ?? null,
  };
  const [accounts, lines] = await Promise.all([
    getOwnHouseholdAccounts(session),
    getHouseholdIncomeLines(db, scope, clock),
  ]);
  return buildArcaSummary({ accounts, lines, ...clock });
}
