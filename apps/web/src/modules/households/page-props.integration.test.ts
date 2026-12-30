import { beforeEach, describe, expect, it, vi } from "vitest";

const currentHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(currentHeaders.value),
}));

import { getCurrentSession } from "@/modules/auth";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";
import { withTestDb } from "@/platform/db/test/harness";

import { requestHouseholdDeletion } from "./household-deletion";
import {
  getAnalysisStartProps,
  getHouseholdDeletionNotices,
  getPeoplePageProps,
} from "./page-props";
import { createHouseholdSettingsRepository } from "./repository";
import { scopeForNewHousehold } from "./scope";
import { createHousehold } from "./service";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
  currentHeaders.value = new Headers();
});

describe("getPeoplePageProps (integration)", () => {
  it("names the household on screen and until when it could be restored", async () => {
    await withTestDb(async (db) => {
      const headers = await signUpVerifiedUser(db, {
        name: "Dona",
        email: "props@example.com",
        password: "correct-horse",
      });
      currentHeaders.value = headers;
      await createHousehold(
        { name: "Casa Azul", timeZone: "America/Sao_Paulo", reserveMultiple: 6 },
        await getCurrentSession(),
        db,
        headers,
      );
      const session = await getCurrentSession();
      if (!session?.householdId) {
        throw new Error("no active household");
      }

      const props = await getPeoplePageProps({ ...session, householdId: session.householdId });

      expect(props.householdId).toBe(session.householdId);
      expect(props.householdName).toBe("Casa Azul");
      expect(props.restorableUntil).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      expect(props).not.toHaveProperty("analysisStart");
    });
  });
});

describe("getAnalysisStartProps (integration)", () => {
  it("reads only the session's household, read-only for a member", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA, householdB }) => {
      await createHouseholdSettingsRepository(scopeForNewHousehold(householdA)).create(db, {
        timeZone: "America/Sao_Paulo",
        reserveMultiple: 6,
        analysisStart: "2026-03-10",
      });
      await joinHousehold(db, userB.id, householdA, "member");

      expect(await getAnalysisStartProps(userA.session)).toMatchObject({
        householdId: householdA,
        analysisStart: "2026-03-10",
        canManage: true,
      });
      expect(
        await getAnalysisStartProps({ ...userB.session, householdId: householdA }),
      ).toMatchObject({ canManage: false });
      expect(await getAnalysisStartProps(userB.session)).toMatchObject({
        householdId: householdB,
        analysisStart: null,
      });
    });
  });
});

describe("getHouseholdDeletionNotices (integration)", () => {
  it("dates the last day to restore in the household's time zone", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await createHouseholdSettingsRepository(scopeForNewHousehold(householdA)).create(db, {
        timeZone: "Pacific/Auckland",
        reserveMultiple: 6,
        analysisStart: null,
      });
      await joinHousehold(db, userB.id, householdA, "member");
      await requestHouseholdDeletion(userA.session, db, new Date("2026-10-03T12:00:00.000Z"));

      expect(await getHouseholdDeletionNotices(userB.session)).toEqual([
        {
          id: householdA,
          householdName: "Household A",
          ownerName: expect.any(String) as string,
          restorableUntil: "11/10/2026",
        },
      ]);
    });
  });
});
