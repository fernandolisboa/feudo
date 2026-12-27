import { describe, expect, it } from "vitest";

import { withTestDb } from "@/platform/db/test/harness";

import {
  createHouseholdSettingsRepository,
  HouseholdSettingsUpdateFailedError,
  updateReserveMultiple,
} from "./repository";
import { scopeForNewHousehold } from "./scope";
import { withTwoHouseholds } from "./test/with-two-households";

describe("household settings repository isolation (integration)", () => {
  it("reads only the scoped household's own settings", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      const settingsA = await createHouseholdSettingsRepository(householdA.scope).get(db);
      const settingsB = await createHouseholdSettingsRepository(householdB.scope).get(db);

      expect(settingsA).toEqual(householdA.settings);
      expect(settingsB).toEqual(householdB.settings);
    });
  });

  it("does not write another household's settings", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      await createHouseholdSettingsRepository(householdA.scope).update(db, {
        reserveMultiple: 12,
      });

      const settingsB = await createHouseholdSettingsRepository(householdB.scope).get(db);
      expect(settingsB).toEqual(householdB.settings);
    });
  });

  it("throws instead of silently no-op'ing when the household has no settings row", async () => {
    await withTestDb(async (db) => {
      const scope = scopeForNewHousehold(crypto.randomUUID());

      await expect(
        createHouseholdSettingsRepository(scope).update(db, { reserveMultiple: 12 }),
      ).rejects.toThrow(HouseholdSettingsUpdateFailedError);
    });
  });

  it("updateReserveMultiple changes only the scoped household's own multiple", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      await updateReserveMultiple(householdA.scope, 12, db);

      const settingsA = await createHouseholdSettingsRepository(householdA.scope).get(db);
      const settingsB = await createHouseholdSettingsRepository(householdB.scope).get(db);
      expect(settingsA?.reserveMultiple).toBe(12);
      expect(settingsB?.reserveMultiple).toBe(householdB.settings.reserveMultiple);
    });
  });

  it("never reads or writes another household's analysis start", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      await createHouseholdSettingsRepository(householdB.scope).update(db, {
        analysisStart: "2026-05-01",
      });
      await createHouseholdSettingsRepository(householdA.scope).update(db, {
        analysisStart: "2026-03-10",
      });

      const settingsA = await createHouseholdSettingsRepository(householdA.scope).get(db);
      const settingsB = await createHouseholdSettingsRepository(householdB.scope).get(db);
      expect(settingsA?.analysisStart).toBe("2026-03-10");
      expect(settingsB?.analysisStart).toBe("2026-05-01");
    });
  });
});
