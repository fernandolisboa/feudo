import { localDateOf } from "@feudo/core";

import type { SimpleOutcome } from "@/lib/outcome";
import { errorName } from "@/lib/error-name";
import type { Database } from "@/platform/db/client";

import {
  createHouseholdSettingsRepository,
  createMemberAnalysisStartRepository,
} from "./repository";
import type { HouseholdScope } from "./scope";
import { DEFAULT_TIME_ZONE } from "./validation";

export type SetAnalysisStartOutcome = SimpleOutcome<"ok" | "future_date" | "failed">;

async function isAfterToday(
  scope: HouseholdScope,
  date: string | null,
  db: Database,
  now: Date,
): Promise<boolean> {
  if (date === null) return false;
  const settings = await createHouseholdSettingsRepository(scope).get(db);
  return date > localDateOf(now, settings?.timeZone ?? DEFAULT_TIME_ZONE);
}

export async function setAnalysisStart(
  scope: HouseholdScope,
  analysisStart: string | null,
  db: Database,
  now: Date,
): Promise<SetAnalysisStartOutcome> {
  const repository = createHouseholdSettingsRepository(scope);
  try {
    if (await isAfterToday(scope, analysisStart, db, now)) {
      return { status: "future_date" };
    }
    await repository.update(db, { analysisStart });
    return { status: "ok" };
  } catch (error) {
    console.warn(`households: setting the analysis start failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export type SetMemberAnalysisStartOutcome = SimpleOutcome<
  "ok" | "future_date" | "not_member" | "failed"
>;

// A null start puts the member back on the household's date.
export async function setMemberAnalysisStart(
  scope: HouseholdScope,
  memberId: string,
  analysisStart: string | null,
  db: Database,
  now: Date,
): Promise<SetMemberAnalysisStartOutcome> {
  const repository = createMemberAnalysisStartRepository(scope);
  try {
    if (await isAfterToday(scope, analysisStart, db, now)) {
      return { status: "future_date" };
    }
    const status =
      analysisStart === null
        ? await repository.clear(db, memberId)
        : await repository.set(db, memberId, analysisStart);
    return { status };
  } catch (error) {
    console.warn(`households: setting a member's analysis start failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
