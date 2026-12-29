// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/modules/auth", () => ({
  ClearOfflineCopies: () => null,
  SignedInAs: ({ email }: { email: string }) => <p>switch from {email}</p>,
  getCurrentSession: () => Promise.resolve({ userId: "user-1", email: "ana@example.com" }),
  redirectIfAccountDeletionPending: () => Promise.resolve(),
  redirectIfTermsOutdated: () => undefined,
}));
vi.mock("@/modules/households", () => ({
  OnboardingForm: () => null,
  OnboardingInvitesPanel: () => null,
  PendingHouseholdDeletions: () => null,
  getOnboardingInvites: () => Promise.resolve([]),
  getPendingHouseholdDeletions: () => Promise.resolve([]),
  resolveOnboardingRoute: () => null,
  t: {
    onboarding: {
      overline: "Step",
      title: "Create",
      subtitle: "Sub",
      tabCreate: "Create",
      tabInvite: "Invite",
    },
  },
}));
vi.mock("@/modules/privacy", () => ({
  DeleteAccountSection: () => null,
  getDeleteAccountSectionProps: () => Promise.resolve({}),
}));

import OnboardingPage from "./page";

afterEach(cleanup);

describe("OnboardingPage", () => {
  it("says who is signed in and offers another account", async () => {
    render(await OnboardingPage());

    expect(screen.getByText("switch from ana@example.com")).not.toBeNull();
  });
});
