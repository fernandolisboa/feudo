// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ userId: "user-1", email: "ana@example.com" }));
const redirectIfTermsOutdated = vi.hoisted(() => vi.fn());
const getInvitationPreview = vi.hoisted(() => vi.fn());

vi.mock("@/modules/auth", () => ({
  AuthShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SignedInAs: ({ email, next }: { email: string; next: string }) => (
    <p>
      switch from {email} to {next}
    </p>
  ),
  getCurrentSession: () => Promise.resolve(session),
  redirectIfAccountDeletionPending: () => Promise.resolve(),
  redirectIfTermsOutdated,
}));

vi.mock("@/modules/households", () => ({
  AcceptInvitationButton: () => null,
  getInvitationPreview,
  t: {
    inviteAcceptPage: {
      title: "Invite",
      description: "Join {householdName} as {role}.",
      alreadyMember: "Already in {householdName}.",
      wrongEmail: "Another email.",
      notFound: "Gone.",
      loadFailed: "Could not load.",
      retry: "Retry",
      goToApp: "Open",
    },
    casa: { roles: { member: "member", admin: "admin", owner: "owner" } },
  },
}));

import InviteAcceptPage from "./page";

async function show(preview: object): Promise<void> {
  getInvitationPreview.mockResolvedValue(preview);
  render(await InviteAcceptPage({ params: Promise.resolve({ id: "invitation-1" }) }));
}

beforeEach(() => {
  redirectIfTermsOutdated.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("InviteAcceptPage", () => {
  it("shows the household name verbatim, never expanding patterns or placeholders inside it", async () => {
    await show({ status: "ok", householdName: "Casa $& {role} $'", role: "member" });

    expect(screen.getByText("Join Casa $& {role} $' as member.")).not.toBeNull();
  });

  it("keeps the invite through new terms", async () => {
    await show({ status: "ok", householdName: "Casa", role: "member" });

    expect(redirectIfTermsOutdated).toHaveBeenCalledWith(session, "/convite/invitation-1");
  });

  it("lets someone signed in with another email switch and come back", async () => {
    await show({ status: "wrong_email" });

    expect(screen.getByText("switch from ana@example.com to /convite/invitation-1")).not.toBeNull();
  });

  it("says when the invite was already used", async () => {
    await show({ status: "already_member", householdName: "Casa Azul" });

    expect(screen.getByText("Already in Casa Azul.")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Open" }).getAttribute("href")).toBe("/");
  });

  it("offers another try when the invite could not be loaded", async () => {
    await show({ status: "failed" });

    expect(screen.getByRole("link", { name: "Retry" }).getAttribute("href")).toBe(
      "/convite/invitation-1",
    );
  });
});
