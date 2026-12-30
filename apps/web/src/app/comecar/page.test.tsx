// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getHouseholdDeletionNoticesMock = vi.hoisted(() => vi.fn());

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
  HouseholdDeletionNotices: ({ notices }: { notices: { id: string }[] }) => (
    <p>notices for {notices.map((notice) => notice.id).join(",")}</p>
  ),
  getHouseholdDeletionNotices: getHouseholdDeletionNoticesMock,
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

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  getHouseholdDeletionNoticesMock.mockReset().mockResolvedValue([]);
});

describe("OnboardingPage", () => {
  it("says who is signed in and offers another account", async () => {
    render(await OnboardingPage());

    expect(screen.getByText("switch from ana@example.com")).not.toBeNull();
  });

  it("tells a member about a deleted household above the create card", async () => {
    getHouseholdDeletionNoticesMock.mockResolvedValue([{ id: "h-9" }]);

    render(await OnboardingPage());

    const notices = screen.getByText("notices for h-9");
    const title = screen.getByRole("heading", { level: 1 });
    expect(notices.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });
});
