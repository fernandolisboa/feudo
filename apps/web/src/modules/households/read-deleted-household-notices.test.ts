import { afterEach, describe, expect, it, vi } from "vitest";

const getDeletedHouseholdNoticesMock = vi.hoisted(() => vi.fn());
vi.mock("./page-props", () => ({
  getDeletedHouseholdNotices: getDeletedHouseholdNoticesMock,
}));

import { readDeletedHouseholdNotices } from "./read-deleted-household-notices";

const session = { userId: "user-1" } as Parameters<typeof readDeletedHouseholdNotices>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readDeletedHouseholdNotices", () => {
  it("reads the session's deleted households", async () => {
    const notices = [{ key: "membership-1:1000", householdName: "Casa da praia" }];
    getDeletedHouseholdNoticesMock.mockResolvedValue(notices);

    expect(await readDeletedHouseholdNotices(session)).toEqual(notices);
    expect(getDeletedHouseholdNoticesMock).toHaveBeenCalledWith(session);
  });

  it("logs the error's name and answers null when the query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("connection string with a secret");
    failure.name = "ConnectionError";
    getDeletedHouseholdNoticesMock.mockRejectedValue(failure);

    expect(await readDeletedHouseholdNotices(session)).toBeNull();
    expect(log).toHaveBeenCalledWith("Deleted household notices failed", {
      errorName: "ConnectionError",
    });
  });
});
