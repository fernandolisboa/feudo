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

import ForgotPasswordPage from "./page";

const page = async (params: { next?: string } = {}) =>
  render(await ForgotPasswordPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  getCurrentSessionMock.mockReset().mockResolvedValue(null);
  redirectIfPendingMock.mockReset();
});

afterEach(cleanup);

describe("forgot password page", () => {
  it("shows the form and its way back to whoever is signed out", async () => {
    await page();

    expect(screen.getByRole("button", { name: "Enviar link" })).not.toBeNull();
    expect(screen.getByRole("link", { name: "Voltar para entrar" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Trocar de conta" })).toBeNull();
  });

  it("keeps the form for whoever is signed in, after saying who that is", async () => {
    getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });

    const { container } = await page({ next: "/convite/abc" });

    const signedIn = screen.getByText("Você entrou como a@example.com.");
    const submit = screen.getByRole("button", { name: "Enviar link" });
    expect(signedIn.compareDocumentPosition(submit)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("link", { name: "Ir para o Feudo" }).getAttribute("href")).toBe(
      "/convite/abc",
    );
    expect(container.querySelector<HTMLInputElement>('input[name="next"]')?.value).toBe(
      "/convite/abc",
    );
    expect(screen.queryByRole("link", { name: "Voltar para entrar" })).toBeNull();
  });

  it("hands the destination to the sign-out when switching account", async () => {
    getCurrentSessionMock.mockResolvedValue({ email: "a@example.com" });
    signOutActionMock.mockReset().mockResolvedValue({ status: "error", message: "falhou" });
    await page({ next: "/convite/abc" });

    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Trocar de conta" }));
      return Promise.resolve();
    });

    expect(signOutActionMock).toHaveBeenCalledWith("/convite/abc");
  });

  it("sends whoever asked to be deleted to cancel it", async () => {
    await page();

    expect(redirectIfPendingMock).toHaveBeenCalledWith(null);
  });
});
