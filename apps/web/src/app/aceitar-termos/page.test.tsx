// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());
const getArcaConnectionViewMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: getCurrentSessionMock,
  redirectIfAccountDeletionPending: vi.fn(),
}));
vi.mock("@/modules/privacy", async (importOriginal) => ({
  t: (await importOriginal<typeof import("@/modules/privacy")>()).t,
  getDeleteAccountSectionProps: vi.fn().mockResolvedValue({}),
  DeleteAccountSection: () => null,
  ExportDataSection: () => null,
  getArcaConnectionView: getArcaConnectionViewMock,
  ArcaConnectionSection: (props: { connection: { appName: string } | null; compact?: boolean }) =>
    props.connection ? `${props.connection.appName}:${String(props.compact)}` : null,
}));

import { TERMS_VERSION } from "@/modules/auth";

import AcceptTermsPage from "./page";

const page = async (next: string) => AcceptTermsPage({ searchParams: Promise.resolve({ next }) });

beforeEach(() => {
  getArcaConnectionViewMock.mockReset().mockResolvedValue(null);
  getCurrentSessionMock
    .mockReset()
    .mockResolvedValue({ email: "ana@example.com", termsVersion: "old", householdId: "h-1" });
});

afterEach(cleanup);

describe("terms acceptance page", () => {
  it("carries a safe destination into the form and drops any other", async () => {
    const safe = render(await page("/convite/abc"));
    expect(safe.container.querySelector<HTMLInputElement>('input[name="next"]')?.value).toBe(
      "/convite/abc",
    );
    cleanup();

    const hostile = render(await page("//evil.example"));
    expect(hostile.container.querySelector('input[name="next"]')).toBeNull();
  });

  it("offers to disconnect a connected app without accepting anything", async () => {
    getArcaConnectionViewMock.mockResolvedValue({ appName: "Arca" });

    const { container } = render(await page("/"));

    expect(container.textContent).toContain("Arca:true");
    expect(getArcaConnectionViewMock).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: "h-1" }),
    );
  });

  it("never leaves for another origin once the terms are current", async () => {
    getCurrentSessionMock.mockResolvedValue({ termsVersion: TERMS_VERSION });

    await expect(page("https://evil.example")).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
  });

  it("says who is signed in and offers another account", async () => {
    render(await page("/convite/abc"));

    expect(screen.getByText("Você entrou como ana@example.com.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Trocar de conta" })).toBeDefined();
  });
});

describe("terms acceptance page after the recorded acceptance was cleared", () => {
  it("asks to check the name instead of announcing a new version", async () => {
    getCurrentSessionMock.mockResolvedValue({
      email: "ana@example.com",
      userId: "u-1",
      name: "Nome do Cadastro",
      termsVersion: "",
      householdId: null,
    });

    const { container } = render(await page("/convite/abc"));

    expect(screen.getByRole("heading", { name: "Confirme seus dados" })).toBeDefined();
    expect(container.textContent).not.toContain("nova versão");
    const name = screen.getByLabelText<HTMLInputElement>("Seu nome");
    expect(name.value).toBe("Nome do Cadastro");
    expect(name.required).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[name="viewerId"]')?.value).toBe("u-1");
    expect(container.querySelector<HTMLInputElement>('input[name="next"]')?.value).toBe(
      "/convite/abc",
    );
  });

  it("keeps the new-version page for an older acceptance, with no name field", async () => {
    render(await page("/"));

    expect(screen.getByRole("heading", { name: "Termos atualizados" })).toBeDefined();
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
  });
});
