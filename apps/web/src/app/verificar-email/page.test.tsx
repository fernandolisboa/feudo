// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());
const redirectIfPendingMock = vi.hoisted(() => vi.fn());
const signOutActionMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/auth/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  signOutAction: signOutActionMock,
}));
vi.mock("@/platform/pwa/offline-copies", () => ({
  clearOfflineCopies: () => Promise.resolve(),
}));
vi.mock("@/platform/pwa/push-device", () => ({ forgetThisDevice: () => Promise.resolve() }));

vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: getCurrentSessionMock,
  redirectIfAccountDeletionPending: redirectIfPendingMock,
}));

import { t } from "@/modules/auth";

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

    expect(
      screen.getByText(t.verifyEmail.body.replace("{email}", () => "a$&b$'c$`d@example.com")),
    ).not.toBeNull();
  });

  it("offers a new link when the confirmation link no longer works", async () => {
    render(await VerifyEmailPage({ searchParams: Promise.resolve({ link: "expirado" }) }));

    expect(screen.getByText(t.verifyEmail.linkExpired)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.verifyEmail.sendNewLink })).not.toBeNull();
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

      expect(screen.getByRole("link", { name: t.verifyEmail.backToSignIn })).not.toBeNull();
      expect(screen.queryByRole("button", { name: "Trocar de conta" })).toBeNull();
    },
  );

  it.each(views)(
    "says who is signed in and offers to go on or switch instead of the links (%s)",
    async (_name, params) => {
      getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });

      render(
        await VerifyEmailPage({
          searchParams: Promise.resolve({ ...params, next: "/convite/abc" }),
        }),
      );

      expect(screen.getByText("Você entrou como a@example.com.")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Trocar de conta" })).not.toBeNull();
      expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
        "/convite/abc",
      ]);
    },
  );

  it("tells whoever is signed in the link expired before offering a link for another sign-up", async () => {
    getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });

    const { container } = render(
      await VerifyEmailPage({ searchParams: Promise.resolve({ link: "expirado" }) }),
    );

    const text = container.textContent;
    const order = [
      "Este link de confirmação é inválido ou expirou.",
      "Você entrou como a@example.com.",
      "Para confirmar outro cadastro, informe o e-mail dele e receba um novo link.",
      t.verifyEmail.sendNewLink,
    ].map((part) => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    expect(text).not.toContain(t.verifyEmail.linkExpired);
  });

  it("hands the destination to the sign-out when switching account", async () => {
    getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });
    signOutActionMock.mockReset().mockResolvedValue({ status: "error", message: "falhou" });
    render(await VerifyEmailPage({ searchParams: Promise.resolve({ next: "/convite/abc" }) }));

    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Trocar de conta" }));
      return Promise.resolve();
    });

    expect(signOutActionMock).toHaveBeenCalledWith("/convite/abc");
  });

  it("sends whoever asked to be deleted to cancel it, as the other entry pages do", async () => {
    await VerifyEmailPage({ searchParams: Promise.resolve({}) });

    expect(redirectIfPendingMock).toHaveBeenCalledWith(null);
  });
});
