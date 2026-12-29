import { isNull, notInArray, or, type Column, type SQL } from "drizzle-orm";

import { ACCOUNT_FAILURES } from "./ai-client";

export const ACCOUNT_FAILURES_PER_HOUR = 5;

export type AccountFailureCap = { since: Date; limit: number };

// Saving the key settings restarts the count: a refusal recorded before it
// says nothing about the key the household has now.
export function accountFailureCap(now: Date, keySettingsSavedAt: Date | null): AccountFailureCap {
  const anHourAgo = new Date(now.getTime() - 60 * 60_000);
  return {
    since:
      keySettingsSavedAt !== null && keySettingsSavedAt > anHourAgo
        ? keySettingsSavedAt
        : anHourAgo,
    limit: ACCOUNT_FAILURES_PER_HOUR,
  };
}

export function countsAgainstQuotas(failureReason: Column): SQL | undefined {
  return or(isNull(failureReason), notInArray(failureReason, [...ACCOUNT_FAILURES]));
}
