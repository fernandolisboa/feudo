// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentSessionMock = vi.hoisted(() => vi.fn());
const readConfirmationMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: getCurrentSessionMock,
  readConfirmation: readConfirmationMock,
  ClearOfflineCopies: () => null,
  ConfirmEmailForm: (props: object) => <p>confirm {JSON.stringify(props)}</p>,
  EmailLinkInsteadForm: (props: object) => <p>email link {JSON.stringify(props)}</p>,
}));

import ConfirmEmailPage from "./page";

const email = "ana@example.com";
const next = "/convite/abc";

async function page(searchParams: Record<string, string>) {
  return render(await ConfirmEmailPage({ searchParams: Promise.resolve(searchParams) }));
}

beforeEach(() => {
  getCurrentSessionMock.mockReset().mockResolvedValue(null);
  readConfirmationMock.mockReset().mockResolvedValue({ status: "pending", email });
});

afterEach(cleanup);

describe("confirmation page", () => {
  it("asks for the password of the email in the token, never one from the address bar", async () => {
    await page({ token: "tok", next, email: "other@example.com" });

    expect(screen.getByText(`confirm ${JSON.stringify({ email, token: "tok", next })}`)).not.toBe(
      null,
    );
    expect(screen.getByText(`email link ${JSON.stringify({ email, next })}`)).not.toBeNull();
  });

  it.each([
    [{ token: "old", next }, "/verificar-email?link=expirado&next=%2Fconvite%2Fabc"],
    [{ next: "https://evil.example" }, "/verificar-email?link=expirado"],
  ])("explains a link that no longer works, keeping the invite", async (params, target) => {
    readConfirmationMock.mockResolvedValue({ status: "not_found" });

    await expect(page(params)).rejects.toThrow(
      new RegExp(`^NEXT_REDIRECT:${target.replace("?", "\\?")}$`),
    );
  });

  it.each([
    [next, next],
    ["//evil.example", "/"],
  ])("sends whoever is already signed in as that email on (%s)", async (destination, target) => {
    getCurrentSessionMock.mockResolvedValue({ email: "Ana@example.com" });

    await expect(page({ token: "tok", next: destination })).rejects.toThrow(
      new RegExp(`^NEXT_REDIRECT:${target}$`),
    );
  });

  it("sends a sign-up already confirmed to sign in, keeping the invite", async () => {
    readConfirmationMock.mockResolvedValue({ status: "confirmed", email });

    await expect(page({ token: "tok", next })).rejects.toThrow(
      /^NEXT_REDIRECT:\/entrar\?confirmado=1&next=%2Fconvite%2Fabc$/,
    );
  });

  it("still asks when someone else is signed in", async () => {
    getCurrentSessionMock.mockResolvedValue({ email: "other@example.com" });

    await page({ token: "tok" });

    expect(screen.getByText(/^confirm /)).not.toBeNull();
  });
});
