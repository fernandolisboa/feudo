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
  ClearOfflineCopies: () => null,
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

describe("sign-in page after a confirmation link that failed", () => {
  it.each(["TOKEN_EXPIRED", "INVALID_TOKEN", "USER_NOT_FOUND"])(
    "explains %s on the confirmation page, keeping the invite",
    async (error) => {
      await expect(signInPage({ error, next: "/convite/abc" })).rejects.toThrow(
        "NEXT_REDIRECT:/verificar-email?link=expirado&next=%2Fconvite%2Fabc",
      );
    },
  );

  it("stays on sign-in for another error and for a connected app's own query", async () => {
    await expect(signInPage({ error: "access_denied" })).resolves.toBeDefined();
    cleanup();
    await expect(signInPage({ ...PLUGIN_QUERY, error: "INVALID_TOKEN" })).resolves.toBeDefined();
  });
});
