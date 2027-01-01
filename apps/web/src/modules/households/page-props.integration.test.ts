import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const currentHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(currentHeaders.value),
}));

import { getCurrentSession } from "@/modules/auth";
import { member } from "@/modules/auth/schema";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";
import { withTestDb } from "@/platform/db/test/harness";

import { requestHouseholdDeletion, restoreHousehold } from "./household-deletion";
import {
  getAnalysisStartProps,
  getDeletedHouseholdNotices,
  getHouseholdDeletionNotices,
  getPeoplePageProps,
} from "./page-props";
import {
  createHouseholdSettingsRepository,
  createMemberAnalysisStartRepository,
} from "./repository";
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
      expect(props.ownStarts).toEqual({});
      expect(props.todayIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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

describe("calculation starts on the Pessoas page (integration)", () => {
  it("lists each member's own date and tells the household section someone has one", async () => {
    await withTwoUsers(async ({ db, userB, householdA, userA }) => {
      const biaMembership = await joinHousehold(db, userB.id, householdA, "member");
      expect(await getAnalysisStartProps(userA.session)).toMatchObject({ hasOwnStarts: false });

      await createMemberAnalysisStartRepository(scopeForNewHousehold(householdA)).set(
        db,
        biaMembership,
        "2026-03-10",
      );

      expect(await getAnalysisStartProps(userA.session)).toMatchObject({
        analysisStart: null,
        hasOwnStarts: true,
      });
      expect(await getAnalysisStartProps(userB.session)).toMatchObject({ hasOwnStarts: false });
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

describe("getDeletedHouseholdNotices (integration)", () => {
  const FIRST = new Date("2026-10-03T12:00:00.000Z");
  const SECOND = new Date("2026-10-05T12:00:00.000Z");
  const GRACE_MS = 7 * 24 * 60 * 60 * 1000;

  it("keys one notice per deleted household by the viewer's own membership, for owner and member", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      const memberMembershipId = await joinHousehold(db, userB.id, householdA, "member");
      const [ownerRow] = await db
        .select({ id: member.id })
        .from(member)
        .where(and(eq(member.organizationId, householdA), eq(member.userId, userA.id)));
      await requestHouseholdDeletion(userA.session, db, FIRST);

      expect(await getDeletedHouseholdNotices(userA.session)).toEqual([
        {
          key: `${ownerRow?.id ?? ""}:${String(FIRST.getTime() + GRACE_MS)}`,
          householdName: "Household A",
        },
      ]);
      expect(await getDeletedHouseholdNotices(userB.session)).toEqual([
        {
          key: `${memberMembershipId}:${String(FIRST.getTime() + GRACE_MS)}`,
          householdName: "Household A",
        },
      ]);
    });
  });

  it("tells a person of household B nothing about A", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await requestHouseholdDeletion(userA.session, db, FIRST);

      expect(await getDeletedHouseholdNotices(userB.session)).toEqual([]);
    });
  });

  it("drops the notice on restore and gives a second deletion a new key", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA, "member");
      await requestHouseholdDeletion(userA.session, db, FIRST);
      const [before] = await getDeletedHouseholdNotices(userB.session);

      await restoreHousehold(householdA, userA.session, db);
      expect(await getDeletedHouseholdNotices(userB.session)).toEqual([]);

      await requestHouseholdDeletion(userA.session, db, SECOND);
      const [after] = await getDeletedHouseholdNotices(userB.session);
      expect(before?.key).toBeDefined();
      expect(after?.key).not.toBe(before?.key);
    });
  });
});
