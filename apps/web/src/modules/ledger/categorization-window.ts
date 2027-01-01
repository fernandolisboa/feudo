import { cache } from "react";

import {
  dashboardMonthRange,
  earliestStart,
  firstCountedMonth,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  partialStartMonth,
  sharedStart,
  yearMonthOf,
  type KindContext,
  type YearMonth,
} from "@feudo/core";

import type { HouseholdScope, HouseholdSession } from "@/modules/households";
import { DEFAULT_TIME_ZONE, getHouseholdSettings, householdScope } from "@/modules/households";
import { formatIsoDate } from "@/lib/format-date";
import { getDb, type Database } from "@/platform/db/client";

import type { ResolvedLedgerRow } from "./resolve-ledger-rows";
import { readHouseholdDashboardLines } from "./dashboard-lines";

export type UncategorizedWindow = {
  sinceLabel: string;
  startsDiffer: boolean;
  kinds: KindContext;
  rows: ResolvedLedgerRow[];
  history: ResolvedLedgerRow[];
};

function windowStartLabel(windowStart: YearMonth, analysisStart: string | null): string {
  if (analysisStart === null) return formatYearMonth(windowStart);
  const partial = partialStartMonth(analysisStart);
  if (partial !== null && partial >= windowStart) return formatIsoDate(analysisStart);
  const startMonth = firstCountedMonth(analysisStart);
  return formatYearMonth(startMonth > windowStart ? startMonth : windowStart);
}

// The same window and currency as the overview's numbers (dashboardMonthRange
// through readHouseholdDashboardLines, household currency only per ADR-0002):
// what is uncategorized here keeps Visão geral or the reserve target
// incomplete, now or, for a scheduled row (dated after today), from its day on.
// Scheduled rows are offered too, so this count can exceed the one in Visão
// geral's notice. A foreign-currency row is in no number, so
// counting it would claim an incompleteness that categorizing cannot fix.
// The same goes for a row before its account's start: only the categorized
// ones come back, as `history`, for suggestions to learn from.
// Scope-only (no session) so analysis's category-suggestions service — which
// only ever holds a HouseholdScope, never a full session — can read the same
// window a press would send (ledger/ai-suggestion-candidates.ts). Not cached:
// that caller is its own request, with nothing else reading this window
// alongside it.
export async function readCategorizationWindowForScope(
  scope: HouseholdScope,
  db: Database,
  now: Date,
): Promise<UncategorizedWindow> {
  const settings = await getHouseholdSettings(scope, db);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const month = yearMonthOf(now, timeZone);
  const { kinds, rows, earlierRows, starts } = await readHouseholdDashboardLines(db, scope, month, {
    timeZone,
  });
  return {
    sinceLabel: windowStartLabel(dashboardMonthRange(month).from, earliestStart(starts)),
    startsDiffer: sharedStart(starts).differ,
    kinds,
    rows: rows.filter((row) => row.currency === HOUSEHOLD_CURRENCY),
    history: earlierRows.filter(
      (row) => row.currency === HOUSEHOLD_CURRENCY && row.categorization !== null,
    ),
  };
}

// Shared by guided-categorization.ts and link-suggestions.ts: link
// suggestions need this same window and currency, every resolved row, not
// only the uncategorized ones. Wrapped in React's cache() (same pattern as
// auth/session.ts's getCurrentSession) so the counts in Transações' section
// row and the Categorizar or Vínculos page under it, called with the same
// `now` (lib/request-now), share one DB round trip; outside a render (and this
// module's own tests) cache() is a no-op and every call runs fresh.
async function readCategorizationWindowUncached(
  session: HouseholdSession,
  now: Date,
): Promise<UncategorizedWindow> {
  return readCategorizationWindowForScope(householdScope(session), getDb(), now);
}

export const readCategorizationWindow = cache(readCategorizationWindowUncached);
