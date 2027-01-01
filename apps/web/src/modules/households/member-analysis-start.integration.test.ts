import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireHouseholdSessionMock = vi.hoisted(() => vi.fn());
const getViewerRoleMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./require-household-session", () => ({
  requireHouseholdSession: requireHouseholdSessionMock,
}));
vi.mock("./membership", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./membership")>()),
  getViewerRole: getViewerRoleMock,
}));

import { initialActionState } from "@/lib/action-state";
import { TERMS_VERSION } from "@/modules/auth";
import { member, user } from "@/modules/auth/schema";
import type { Database } from "@/platform/db/client";

import { updateMemberAnalysisStartAction } from "./actions";
import { setMemberAnalysisStart } from "./analysis-start";
import { createMemberAnalysisStartRepository } from "./repository";
import { t } from "./strings";
import {
  withTwoHouseholds,
  type SeededHousehold,
  type TwoHouseholds,
} from "./test/with-two-households";

type SeededMembers = TwoHouseholds & { ana: string; bia: string };

async function seedMember(
  db: Database,
  householdId: string,
  name: string,
  role: "owner" | "member" = "member",
): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    name,
    email: `${userId}@example.com`,
    emailVerified: true,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date(),
  });
  const id = crypto.randomUUID();
  await db
    .insert(member)
    .values({ id, organizationId: householdId, userId, role, createdAt: new Date() });
  return id;
}

async function withMembers(run: (seeded: SeededMembers) => Promise<void>): Promise<void> {
  await withTwoHouseholds(async (households) => {
    for (const household of [households.householdA, households.householdB]) {
      await seedMember(households.db, household.id, "Duda", "owner");
    }
    const ana = await seedMember(households.db, households.householdA.id, "Ana");
    const bia = await seedMember(households.db, households.householdB.id, "Bia");
    await run({ ...households, ana, bia });
  });
}

async function datesOf(db: Database, household: SeededHousehold): Promise<[string, string][]> {
  const rows = await createMemberAnalysisStartRepository(household.scope).list(db);
  return rows.map((row) => [row.memberId, row.analysisStart]);
}

function signIn(household: SeededHousehold, role: "owner" | "admin" | "member"): void {
  requireHouseholdSessionMock.mockResolvedValue({ userId: "user", householdId: household.id });
  getViewerRoleMock.mockResolvedValue(role);
}

function form(household: SeededHousehold, memberId: string, analysisStart?: string): FormData {
  const formData = new FormData();
  formData.set("householdId", household.id);
  formData.set("memberId", memberId);
  formData.set("intent", analysisStart === undefined ? "clear" : "set");
  if (analysisStart !== undefined) {
    formData.set("analysisStart", analysisStart);
  }
  return formData;
}

beforeEach(() => {
  requireHouseholdSessionMock.mockReset();
  getViewerRoleMock.mockReset();
});

describe("a member's own calculation start (integration)", () => {
  it("keeps household A from reading, writing or clearing household B's dates", async () => {
    await withMembers(async ({ db, householdA, householdB, ana, bia }) => {
      const inA = createMemberAnalysisStartRepository(householdA.scope);
      const inB = createMemberAnalysisStartRepository(householdB.scope);
      expect(await inB.set(db, bia, "2026-03-10")).toBe("ok");

      expect(await inA.list(db)).toEqual([]);
      expect(await inA.set(db, bia, "2026-05-01")).toBe("not_member");
      expect(await inA.clear(db, bia)).toBe("not_member");
      expect(await datesOf(db, householdB)).toEqual([[bia, "2026-03-10"]]);

      expect(await inA.set(db, ana, "2026-04-01")).toBe("ok");
      expect(await datesOf(db, householdA)).toEqual([[ana, "2026-04-01"]]);
      expect(await datesOf(db, householdB)).toEqual([[bia, "2026-03-10"]]);
    });
  });

  it("lets an owner or admin set, change and clear a member's date", async () => {
    await withMembers(async ({ db, householdA, ana }) => {
      for (const role of ["owner", "admin"] as const) {
        signIn(householdA, role);

        for (const date of ["2026-03-10", "2026-04-02"]) {
          const result = await updateMemberAnalysisStartAction(
            initialActionState,
            form(householdA, ana, date),
          );
          expect(result).toEqual({ status: "success", message: t.casa.analysisStart.saved });
          expect(await datesOf(db, householdA)).toEqual([[ana, date]]);
        }

        await updateMemberAnalysisStartAction(initialActionState, form(householdA, ana));
        expect(await datesOf(db, householdA)).toEqual([]);
      }
    });
  });

  it("refuses a member, another household's member and a stale screen, writing nothing", async () => {
    await withMembers(async ({ db, householdA, householdB, ana, bia }) => {
      signIn(householdA, "member");
      expect(
        await updateMemberAnalysisStartAction(
          initialActionState,
          form(householdA, ana, "2026-03-10"),
        ),
      ).toEqual({ status: "error", message: t.errors.notAllowed });

      signIn(householdA, "owner");
      expect(
        await updateMemberAnalysisStartAction(
          initialActionState,
          form(householdA, bia, "2026-03-10"),
        ),
      ).toEqual({ status: "error", message: t.errors.memberNotFound });
      expect(
        await updateMemberAnalysisStartAction(
          initialActionState,
          form(householdB, bia, "2026-03-10"),
        ),
      ).toEqual({ status: "error", message: t.errors.householdChanged });

      expect(await datesOf(db, householdA)).toEqual([]);
      expect(await datesOf(db, householdB)).toEqual([]);
    });
  });

  it("refuses a date after today in the household's time zone", async () => {
    await withMembers(async ({ db, householdA, ana }) => {
      const now = new Date("2026-05-01T02:00:00.000Z");

      expect(await setMemberAnalysisStart(householdA.scope, ana, "2026-05-01", db, now)).toEqual({
        status: "future_date",
      });
      expect(await setMemberAnalysisStart(householdA.scope, ana, "2026-04-30", db, now)).toEqual({
        status: "ok",
      });
    });
  });

  it("goes with the member row when the person leaves or is removed", async () => {
    await withMembers(async ({ db, householdA, ana }) => {
      await createMemberAnalysisStartRepository(householdA.scope).set(db, ana, "2026-03-10");

      await db.delete(member).where(eq(member.id, ana));

      expect(await datesOf(db, householdA)).toEqual([]);
    });
  });
});
