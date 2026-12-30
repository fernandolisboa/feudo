// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const getDeletedHouseholdNoticesMock = vi.hoisted(() => vi.fn());
vi.mock("../page-props", () => ({
  getDeletedHouseholdNotices: getDeletedHouseholdNoticesMock,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { DeletedHouseholdsSlot } from "./deleted-households-slot";

const session = { userId: "user-1" } as Parameters<typeof DeletedHouseholdsSlot>[0]["session"];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DeletedHouseholdsSlot", () => {
  it("shows the session's deleted households", async () => {
    getDeletedHouseholdNoticesMock.mockResolvedValue([
      { key: "membership-1:1000", householdName: "Casa da praia" },
    ]);

    render(await DeletedHouseholdsSlot({ session, currentName: "Casa nova" }));

    expect(getDeletedHouseholdNoticesMock).toHaveBeenCalledWith(session);
    expect(screen.getByRole("status").textContent).toContain("Casa da praia");
  });

  it("logs the error's name and renders nothing when the query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("connection string with a secret");
    failure.name = "ConnectionError";
    getDeletedHouseholdNoticesMock.mockRejectedValue(failure);

    expect(await DeletedHouseholdsSlot({ session, currentName: "Casa nova" })).toBeNull();
    expect(log).toHaveBeenCalledWith("Deleted household notices failed", {
      errorName: "ConnectionError",
    });
  });
});
