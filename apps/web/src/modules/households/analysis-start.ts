import { localDateOf } from "@feudo/core";

import type { SimpleOutcome } from "@/lib/outcome";
import { errorName } from "@/lib/error-name";
import type { Database } from "@/platform/db/client";

import { createHouseholdSettingsRepository } from "./repository";
import type { HouseholdScope } from "./scope";
import { DEFAULT_TIME_ZONE } from "./validation";

export type SetAnalysisStartOutcome = SimpleOutcome<"ok" | "future_date" | "failed">;

export async function setAnalysisStart(
  scope: HouseholdScope,
  analysisStart: string | null,
  db: Database,
  now: Date,
): Promise<SetAnalysisStartOutcome> {
  const repository = createHouseholdSettingsRepository(scope);
  try {
    const settings = await repository.get(db);
    const today = localDateOf(now, settings?.timeZone ?? DEFAULT_TIME_ZONE);
    if (analysisStart !== null && analysisStart > today) {
      return { status: "future_date" };
    }
    await repository.update(db, { analysisStart });
    return { status: "ok" };
  } catch (error) {
    console.warn(`households: setting the analysis start failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
