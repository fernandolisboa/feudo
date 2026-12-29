import { describe, expect, it } from "vitest";

import type { HouseholdSession } from "./require-household-session";
import { refuseStaleScreen } from "./stale-screen";
import { t } from "./strings";

const session: HouseholdSession = {
  userId: "user-1",
  name: "Member",
  email: "member@example.com",
  householdId: "household-active",
  theme: "caderno",
  layout: "sidebar",
  termsVersion: "test",
};

describe("refuseStaleScreen", () => {
  it("lets the screen of the active household through", () => {
    expect(refuseStaleScreen("household-active", session)).toBeNull();
  });

  it("refuses a screen rendered for another household", () => {
    expect(refuseStaleScreen("household-other", session)).toEqual({
      status: "error",
      message: t.errors.householdChanged,
    });
  });

  it.each([null, undefined, "", "   ", 42])("refuses %j as invalid input", (householdId) => {
    expect(refuseStaleScreen(householdId, session)).toEqual({
      status: "error",
      message: t.errors.invalidInput,
    });
  });
});
