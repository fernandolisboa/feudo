import { eq } from "drizzle-orm";

import { householdSettings } from "./schema";

import type { Database } from "@/platform/db/client";
import type { HouseholdScope } from "./scope";

export type HouseholdSettings = {
  timeZone: string;
  reserveMultiple: number;
  analysisStart: string | null;
};

export type NewHouseholdSettings = Omit<HouseholdSettings, "analysisStart"> & {
  analysisStart?: string | null;
};

export class HouseholdSettingsUpdateFailedError extends Error {
  constructor(householdId: string) {
    super(`No household_settings row exists for household ${householdId}.`);
    this.name = "HouseholdSettingsUpdateFailedError";
  }
}

// Every repository is constructed with the household taken from the session
// (ADR-0001): no method below accepts a household id, only the scope closed
// over at construction time.
export function createHouseholdSettingsRepository(scope: HouseholdScope) {
  return {
    async get(db: Database): Promise<HouseholdSettings | undefined> {
      const rows = await db
        .select({
          timeZone: householdSettings.timeZone,
          reserveMultiple: householdSettings.reserveMultiple,
          analysisStart: householdSettings.analysisStart,
        })
        .from(householdSettings)
        .where(eq(householdSettings.householdId, scope.householdId))
        .limit(1);
      return rows[0];
    },

    async create(db: Database, settings: NewHouseholdSettings): Promise<void> {
      await db.insert(householdSettings).values({ householdId: scope.householdId, ...settings });
    },

    async update(db: Database, patch: Partial<HouseholdSettings>): Promise<void> {
      if (Object.keys(patch).length === 0) {
        return;
      }
      const updated = await db
        .update(householdSettings)
        .set(patch)
        .where(eq(householdSettings.householdId, scope.householdId))
        .returning({ householdId: householdSettings.householdId });
      if (updated.length === 0) {
        throw new HouseholdSettingsUpdateFailedError(scope.householdId);
      }
    },
  };
}

export type HouseholdSettingsRepository = ReturnType<typeof createHouseholdSettingsRepository>;

export async function getHouseholdSettings(
  scope: HouseholdScope,
  db: Database,
): Promise<HouseholdSettings | undefined> {
  return createHouseholdSettingsRepository(scope).get(db);
}

export async function updateReserveMultiple(
  scope: HouseholdScope,
  reserveMultiple: number,
  db: Database,
): Promise<void> {
  await createHouseholdSettingsRepository(scope).update(db, { reserveMultiple });
}
