// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: getCurrentSessionMock,
  redirectIfAccountDeletionPending: vi.fn(),
  ClearOfflineCopies: () => <p>clears offline copies</p>,
}));

import MagicLinkPage from "./link-magico/page";
import SignInPage from "./page";

const PLUGIN_QUERY = {
  response_type: "code",
  client_id: "arca-preview",
  redirect_uri: "http://localhost:3001/v1/feudo/connection/callback",
  sig: "signature",
  exp: "1",
};

async function signInPage(searchParams: Record<string, string>) {
  return render(await SignInPage({ searchParams: Promise.resolve(searchParams) }));
}

const hiddenNext = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>('input[name="next"]')?.value;

beforeEach(() => {
  getCurrentSessionMock.mockReset().mockResolvedValue(null);
});

afterEach(cleanup);

describe("sign-in page", () => {
  it("resumes a connected app's authorization after sign-in, through every way in", async () => {
    const { container } = await signInPage(PLUGIN_QUERY);

    const next = hiddenNext(container) ?? "";
    expect(next).toMatch(/^\/api\/auth\/oauth2\/authorize\?response_type=code&client_id=/);
    expect(next).not.toContain("sig=");
    for (const [name, path] of [
      ["Entrar com link por e-mail", "/entrar/link-magico"],
      ["Criar cadastro", "/registrar"],
    ] as const) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
        `${path}?next=${encodeURIComponent(next)}`,
      );
    }
  });

  it("sends someone already signed in straight on", async () => {
    getCurrentSessionMock.mockResolvedValue({ userId: "user-1" });

    await expect(signInPage(PLUGIN_QUERY)).rejects.toThrow(
      "NEXT_REDIRECT:/api/auth/oauth2/authorize?",
    );
  });

  it.each(["https://evil.example", "//evil.example", "/api/auth/sign-out"])(
    "never carries %s",
    async (next) => {
      const { container } = await signInPage({ next });

      expect(hiddenNext(container)).toBeUndefined();
      expect(screen.getByRole("link", { name: "Criar cadastro" }).getAttribute("href")).toBe(
        "/registrar",
      );
    },
  );
});

describe("magic link page", () => {
  const page = async (next: string) =>
    render(await MagicLinkPage({ searchParams: Promise.resolve({ next }) }));

  it("carries a safe destination and drops any other", async () => {
    const safe = await page("/convite/abc");
    expect(hiddenNext(safe.container)).toBe("/convite/abc");
    cleanup();

    const hostile = await page("https://evil.example");
    expect(hiddenNext(hostile.container)).toBeUndefined();
  });
});

describe("sign-in page after a confirmation that could not sign in", () => {
  it("says the email is confirmed and keeps the invite", async () => {
    const { container } = await signInPage({ confirmado: "1", next: "/convite/abc" });

    expect(screen.getByText("E-mail confirmado. Agora é só entrar.")).not.toBeNull();
    expect(hiddenNext(container)).toBe("/convite/abc");
  });

  it("says nothing otherwise", async () => {
    await signInPage({});

    expect(screen.queryByText("E-mail confirmado. Agora é só entrar.")).toBeNull();
  });
});

const someoneElse = { userId: "user-1", email: "a@example.com" };
const goToApp = () => screen.getByRole("link", { name: "Ir para o Feudo" }).getAttribute("href");

function expectSignedInView(container: HTMLElement) {
  expect(screen.getByText("Você entrou como a@example.com.")).not.toBeNull();
  expect(screen.getByRole("button", { name: "Trocar de conta" })).not.toBeNull();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(screen.queryByText("clears offline copies")).toBeNull();
}

describe("sign-in page with someone else signed in", () => {
  beforeEach(() => {
    getCurrentSessionMock.mockResolvedValue(someoneElse);
  });

  it.each([
    [{ senha: "redefinida" }, "Senha salva. Para entrar com esse cadastro, troque de conta."],
    [{ confirmado: "1" }, "E-mail confirmado. Para entrar com esse cadastro, troque de conta."],
  ] as [Record<string, string>, string][])(
    "says what happened and who is signed in instead of redirecting (%j)",
    async (params, message) => {
      const { container } = await signInPage(params);

      expect(screen.getByText(message)).not.toBeNull();
      expectSignedInView(container);
      expect(goToApp()).toBe("/");
    },
  );

  it("offers the destination as a plain link, a connected app's authorization included", async () => {
    await signInPage({ ...PLUGIN_QUERY, cadastro: "existente" });

    expect(goToApp()).toMatch(/^\/api\/auth\/oauth2\/authorize\?response_type=code/);
  });

  it("shows no notice to whoever followed the link of the repeated sign-up email", async () => {
    const { container } = await signInPage({ cadastro: "existente", next: "/convite/abc" });

    expectSignedInView(container);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(goToApp()).toBe("/convite/abc");
  });

  it.each([{ senha: "x" }, { confirmado: "0" }, { cadastro: "1" }] as Record<string, string>[])(
    "still redirects without a flag it knows (%j)",
    async (params) => {
      await expect(signInPage(params)).rejects.toThrow("NEXT_REDIRECT:/");
    },
  );
});

describe("magic link page with someone else signed in", () => {
  const page = async (params: Record<string, string>) =>
    render(await MagicLinkPage({ searchParams: Promise.resolve(params) }));

  beforeEach(() => {
    getCurrentSessionMock.mockResolvedValue(someoneElse);
  });

  it("offers to go on or switch, then the form without its way back", async () => {
    const { container } = await page({ cadastro: "existente", next: "/convite/abc" });

    expect(screen.getByText("Você entrou como a@example.com.")).not.toBeNull();
    expect(goToApp()).toBe("/convite/abc");
    expect(hiddenNext(container)).toBe("/convite/abc");
    expect(screen.getByRole("button", { name: "Enviar link" })).not.toBeNull();
    expect(screen.queryByRole("link", { name: "Voltar para entrar" })).toBeNull();
  });

  it("redirects without the flag", async () => {
    await expect(page({})).rejects.toThrow("NEXT_REDIRECT:/");
  });
});
