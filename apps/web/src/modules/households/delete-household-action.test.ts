import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestDeletion: vi.fn(), redirect: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./require-household-session", () => ({
  requireHouseholdSession: () =>
    Promise.resolve({ userId: "user-1", householdId: "household-active" }),
}));
vi.mock("./household-deletion", () => ({
  requestHouseholdDeletion: mocks.requestDeletion,
  restoreHousehold: vi.fn(),
}));

import { requestHouseholdDeletionAction } from "./actions";
import { t } from "./strings";

beforeEach(() => {
  mocks.requestDeletion.mockReset().mockResolvedValue({ status: "ok" });
  mocks.redirect.mockReset();
});

describe("requestHouseholdDeletionAction", () => {
  it("refuses a household that is not the session's active one", async () => {
    const result = await requestHouseholdDeletionAction("household-other");

    expect(result).toEqual({ status: "error", message: t.errors.householdChanged });
    expect(mocks.requestDeletion).not.toHaveBeenCalled();
  });

  it("refuses an empty id", async () => {
    const result = await requestHouseholdDeletionAction("  ");

    expect(result).toEqual({ status: "error", message: t.errors.invalidInput });
    expect(mocks.requestDeletion).not.toHaveBeenCalled();
  });

  it("deletes the active household, taking the scope from the session", async () => {
    await requestHouseholdDeletionAction("household-active");

    expect(mocks.requestDeletion).toHaveBeenCalledWith(
      { userId: "user-1", householdId: "household-active" },
      {},
      expect.any(Date),
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });
});
