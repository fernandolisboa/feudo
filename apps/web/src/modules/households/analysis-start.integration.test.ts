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

import { updateAnalysisStartAction } from "./actions";
import { setAnalysisStart } from "./analysis-start";
import { createHouseholdSettingsRepository } from "./repository";
import { t } from "./strings";
import { withTwoHouseholds, type SeededHousehold } from "./test/with-two-households";

function form(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  return formData;
}

function signIn(household: SeededHousehold, role: "owner" | "admin" | "member"): void {
  requireHouseholdSessionMock.mockResolvedValue({ userId: "user", householdId: household.id });
  getViewerRoleMock.mockResolvedValue(role);
}

beforeEach(() => {
  requireHouseholdSessionMock.mockReset();
  getViewerRoleMock.mockReset();
});

describe("setting the analysis start (integration)", () => {
  it("lets an owner or admin set and clear only the active household's start", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      const startOf = async (household: SeededHousehold) =>
        (await createHouseholdSettingsRepository(household.scope).get(db))?.analysisStart;

      for (const role of ["owner", "admin"] as const) {
        signIn(householdA, role);
        const result = await updateAnalysisStartAction(
          initialActionState,
          form({ intent: "set", analysisStart: "2026-03-10", householdId: householdA.id }),
        );
        expect(result.status).toBe("success");
        expect(await startOf(householdA)).toBe("2026-03-10");
        expect(await startOf(householdB)).toBeNull();

        await updateAnalysisStartAction(
          initialActionState,
          form({ intent: "clear", householdId: householdA.id }),
        );
        expect(await startOf(householdA)).toBeNull();
      }
    });
  });

  it("writes neither household when the screen was rendered for another one", async () => {
    await withTwoHouseholds(async ({ db, householdA, householdB }) => {
      signIn(householdA, "owner");

      const result = await updateAnalysisStartAction(
        initialActionState,
        form({ intent: "set", analysisStart: "2026-03-10", householdId: householdB.id }),
      );

      expect(result).toEqual({ status: "error", message: t.errors.householdChanged });
      for (const household of [householdA, householdB]) {
        const settings = await createHouseholdSettingsRepository(household.scope).get(db);
        expect(settings?.analysisStart).toBeNull();
      }
    });
  });

  it("refuses a member, writing nothing", async () => {
    await withTwoHouseholds(async ({ db, householdA }) => {
      signIn(householdA, "member");

      const result = await updateAnalysisStartAction(
        initialActionState,
        form({ intent: "set", analysisStart: "2026-03-10", householdId: householdA.id }),
      );

      expect(result).toEqual({ status: "error", message: t.errors.notAllowed });
      const settings = await createHouseholdSettingsRepository(householdA.scope).get(db);
      expect(settings?.analysisStart).toBeNull();
    });
  });

  it.each(["", "2026-02-30", "1999-12-31", "2999-01-01"])(
    "refuses the date %j",
    async (analysisStart) => {
      await withTwoHouseholds(async ({ db, householdA }) => {
        signIn(householdA, "owner");

        const result = await updateAnalysisStartAction(
          initialActionState,
          form({ intent: "set", analysisStart, householdId: householdA.id }),
        );

        expect(result).toEqual({ status: "error", message: t.errors.invalidDate });
        const settings = await createHouseholdSettingsRepository(householdA.scope).get(db);
        expect(settings?.analysisStart).toBeNull();
      });
    },
  );

  it("measures today in the household's time zone", async () => {
    await withTwoHouseholds(async ({ db, householdA }) => {
      const now = new Date("2026-05-01T02:00:00.000Z");

      expect(await setAnalysisStart(householdA.scope, "2026-05-01", db, now)).toEqual({
        status: "future_date",
      });
      expect(await setAnalysisStart(householdA.scope, "2026-04-30", db, now)).toEqual({
        status: "ok",
      });
    });
  });
});
