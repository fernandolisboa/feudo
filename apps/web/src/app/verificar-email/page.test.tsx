// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());
const redirectIfPendingMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/auth", () => ({
  getCurrentSession: getCurrentSessionMock,
  redirectIfAccountDeletionPending: redirectIfPendingMock,
  SignedInAs: ({ email, next }: { email: string; next?: string }) => (
    <p>
      signed in as {email}, next {next}
    </p>
  ),
  AuthShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResendVerificationByEmailForm: () => <p>resend by email</p>,
  ResendVerificationForm: () => null,
  sanitizeNextPath: (next: string | undefined) => next ?? null,
  withNextPath: (path: string) => path,
  t: {
    verifyEmail: {
      title: "Confirm",
      body: "We sent a link to {email}.",
      bodyMissingEmail: "No email.",
      backToSignIn: "Back",
      linkExpired: "Link expired.",
      signUpAgain: "Sign up again",
    },
  },
}));

import VerifyEmailPage from "./page";

beforeEach(() => {
  getCurrentSessionMock.mockReset().mockResolvedValue(null);
  redirectIfPendingMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("VerifyEmailPage", () => {
  it("shows the address from the link verbatim, replacement patterns included", async () => {
    render(
      await VerifyEmailPage({
        searchParams: Promise.resolve({ email: "a$&b$'c$`d@example.com" }),
      }),
    );

    expect(screen.getByText("We sent a link to a$&b$'c$`d@example.com.")).not.toBeNull();
  });

  it("offers a new link when the confirmation link no longer works", async () => {
    render(await VerifyEmailPage({ searchParams: Promise.resolve({ link: "expirado" }) }));

    expect(screen.getByText("Link expired.")).not.toBeNull();
    expect(screen.getByText("resend by email")).not.toBeNull();
  });

  const views: [string, Record<string, string>][] = [
    ["an expired link", { link: "expirado" }],
    ["a sign-up just made", { email: "b@example.com" }],
    ["no email", {}],
  ];

  it.each(views)(
    "keeps the way to sign in for whoever is signed out (%s)",
    async (_name, params) => {
      render(await VerifyEmailPage({ searchParams: Promise.resolve(params) }));

      expect(screen.getByRole("link", { name: "Back" })).not.toBeNull();
      expect(screen.queryByText(/^signed in as/)).toBeNull();
    },
  );

  it.each(views)(
    "says who is signed in and offers to switch instead of the links (%s)",
    async (_name, params) => {
      getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });

      render(
        await VerifyEmailPage({
          searchParams: Promise.resolve({ ...params, next: "/convite/abc" }),
        }),
      );

      expect(screen.getByText("signed in as a@example.com, next /convite/abc")).not.toBeNull();
      expect(screen.queryByRole("link")).toBeNull();
    },
  );

  it("sends whoever asked to be deleted to cancel it, as the other entry pages do", async () => {
    await VerifyEmailPage({ searchParams: Promise.resolve({}) });

    expect(redirectIfPendingMock).toHaveBeenCalledWith(null);
  });
});
