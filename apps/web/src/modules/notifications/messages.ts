import { formatYearMonth, type YearMonth } from "@feudo/core";

import { interpolateAll } from "@/lib/interpolate";
import type { PushPayload } from "@/lib/push-payload";
import { ROUTES } from "@/lib/routes";

import { t } from "./strings";

export type HouseholdEvent =
  | { kind: "reserve_target_moved"; closedMonth: YearMonth }
  | { kind: "monthly_analysis_ready"; month: YearMonth };

export type UserEvent = { kind: "sync_failing"; connectionId: string; institutionName: string };

// Says what happened and where to look, never an amount (ADR-0012). The tag
// makes a repeat of the same event replace the earlier notification instead
// of stacking.
export function householdEventPayload(
  event: HouseholdEvent,
  householdId: string,
  householdName: string,
): PushPayload {
  switch (event.kind) {
    case "reserve_target_moved":
      return {
        title: t.messages.reserveTargetMoved.title,
        body: interpolateAll(t.messages.reserveTargetMoved.body, { household: householdName }),
        url: ROUTES.reserve,
        tag: `reserve-target:${householdId}:${event.closedMonth}`,
      };
    case "monthly_analysis_ready":
      return {
        title: t.messages.monthlyAnalysisReady.title,
        body: interpolateAll(t.messages.monthlyAnalysisReady.body, {
          household: householdName,
          month: formatYearMonth(event.month),
        }),
        url: ROUTES.analyses,
        tag: `monthly-analysis:${householdId}:${event.month}`,
      };
  }
}

// Preferências' test button: the same path as a real notification, with a
// fixed message and a tag of its own.
export function testPayload(): PushPayload {
  return {
    title: t.messages.test.title,
    body: t.messages.test.body,
    url: ROUTES.preferences,
    tag: "push-test",
  };
}

export function userEventPayload(event: UserEvent): PushPayload {
  return {
    title: t.messages.syncFailing.title,
    body: interpolateAll(t.messages.syncFailing.body, { bank: event.institutionName }),
    url: ROUTES.accounts,
    tag: `sync-failing:${event.connectionId}`,
  };
}
