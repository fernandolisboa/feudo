import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  restoreHousehold: vi.fn(),
  switchHousehold: vi.fn(),
  acceptInvitation: vi.fn(),
  redirectIfTermsOutdated: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  requestHouseholdDeletion: vi.fn(),
  leaveHousehold: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/auth", () => ({
  getCurrentSession: () => Promise.resolve({ userId: "user-1", householdId: "household-other" }),
  redirectIfTermsOutdated: mocks.redirectIfTermsOutdated,
  refuseOtherViewer: () => null,
}));
vi.mock("./require-household-session", () => ({
  requireHouseholdSession: () => Promise.resolve({ userId: "user-1", householdId: "household-a" }),
}));
vi.mock("./household-deletion", () => ({
  requestHouseholdDeletion: mocks.requestHouseholdDeletion,
  restoreHousehold: mocks.restoreHousehold,
}));
vi.mock("./service", () => ({
  createHousehold: vi.fn(),
  switchHousehold: mocks.switchHousehold,
}));
vi.mock("./membership", () => ({
  acceptInvitation: mocks.acceptInvitation,
  leaveHousehold: mocks.leaveHousehold,
}));

import {
  acceptInvitationAction,
  leaveHouseholdAction,
  requestHouseholdDeletionAction,
  restoreHouseholdAction,
} from "./actions";
import { t } from "./strings";

beforeEach(() => {
  mocks.restoreHousehold.mockReset().mockResolvedValue({ status: "ok" });
  mocks.switchHousehold.mockReset().mockResolvedValue({ status: "ok" });
  mocks.acceptInvitation.mockReset().mockResolvedValue({ status: "ok", householdId: "h" });
  mocks.redirectIfTermsOutdated.mockReset();
  mocks.redirect.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.requestHouseholdDeletion.mockReset().mockResolvedValue({ status: "ok" });
  mocks.leaveHousehold.mockReset().mockResolvedValue({ status: "ok" });
});

describe("acceptInvitationAction", () => {
  it("brings someone with outdated terms back to the invite after accepting them", async () => {
    await acceptInvitationAction("invite/1 2");

    expect(mocks.redirectIfTermsOutdated).toHaveBeenCalledWith(
      expect.anything(),
      "/convite/invite%2F1%202",
    );
  });
});

describe("restoreHouseholdAction", () => {
  it("opens the household it restored, then goes home", async () => {
    await restoreHouseholdAction("household-restored");

    expect(mocks.switchHousehold).toHaveBeenCalledWith("household-restored", expect.any(Headers));
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });

  it.each([
    ["is refused", () => mocks.switchHousehold.mockResolvedValue({ status: "failed" })],
    ["throws", () => mocks.switchHousehold.mockRejectedValue(new Error("boom"))],
  ])("still goes home when the switch %s, since the restore counts", async (_, fail) => {
    fail();

    await restoreHouseholdAction("household-restored");

    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });

  it("switches nothing when there was nothing to restore", async () => {
    mocks.restoreHousehold.mockResolvedValue({ status: "not_found" });

    expect(await restoreHouseholdAction("household-x")).toEqual({
      status: "error",
      message: t.errors.householdNotFound,
    });
    expect(mocks.switchHousehold).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe.each([
  [
    "requestHouseholdDeletionAction",
    requestHouseholdDeletionAction,
    mocks.requestHouseholdDeletion,
  ],
  [
    "leaveHouseholdAction",
    (householdId: string) => leaveHouseholdAction(householdId, "user-1"),
    mocks.leaveHousehold,
  ],
])("%s", (_, action, write) => {
  it("refreshes the shared layout, whose switcher and notices changed, before going home", async () => {
    await action("household-a");

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mocks.revalidatePath.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.redirect.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });

  it("refreshes nothing when it fails", async () => {
    write.mockResolvedValue({ status: "failed" });

    await action("household-a");

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
