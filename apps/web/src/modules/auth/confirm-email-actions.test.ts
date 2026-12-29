import { beforeEach, describe, expect, it, vi } from "vitest";

import { initialActionState } from "@/lib/action-state";

const service = vi.hoisted(() => ({ confirmEmail: vi.fn(), signIn: vi.fn() }));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("./service", () => service);

import { confirmEmailAction, signInAction } from "./actions";
import { t } from "./strings";

const next = "/convite/abc123";
const query = "&next=%2Fconvite%2Fabc123";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

const confirm = (fields: Record<string, string> = {}) =>
  confirmEmailAction(
    initialActionState,
    form({ token: "tok", password: "correct-horse", ...fields }),
  );

beforeEach(() => {
  service.confirmEmail.mockReset().mockResolvedValue({ status: "signed_in" });
  service.signIn.mockReset();
});

describe("confirmEmailAction", () => {
  it("never takes the email from the form", async () => {
    await expect(confirm({ email: "other@example.com", next })).rejects.toThrow(
      `NEXT_REDIRECT:${next}`,
    );

    expect(service.confirmEmail).toHaveBeenCalledWith(
      { token: "tok", password: "correct-horse" },
      expect.any(Headers),
    );
  });

  it("goes home without a destination, or with one outside the app", async () => {
    await expect(confirm({ next: "//evil.example" })).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
  });

  it.each([
    ["confirmed_without_session", `/entrar?confirmado=1${query}`],
    ["invalid_token", `/verificar-email?link=expirado${query}`],
  ])("redirects on %s", async (status, target) => {
    service.confirmEmail.mockResolvedValue({ status });

    await expect(confirm({ next })).rejects.toThrow(`NEXT_REDIRECT:${target}`);
  });

  it.each([
    ["invalid_credentials", t.confirmEmail.notThisPassword],
    ["rate_limited", t.errors.rateLimited],
    ["failed", t.errors.confirmFailed],
  ])("explains %s", async (status, message) => {
    service.confirmEmail.mockResolvedValue({ status });

    expect(await confirm()).toEqual({ status: "error", message });
  });

  it("asks for the password before anything else", async () => {
    expect(await confirm({ password: "" })).toEqual({
      status: "error",
      message: t.errors.invalidInput,
    });
    expect(service.confirmEmail).not.toHaveBeenCalled();
  });
});

describe("signInAction for an unconfirmed sign-up", () => {
  it("names the email, so the screen can offer to resend", async () => {
    service.signIn.mockResolvedValue({ status: "email_not_verified" });

    const state = await signInAction(
      initialActionState,
      form({ email: " Ana@Example.com ", password: "correct-horse" }),
    );

    expect(state).toEqual({
      status: "error",
      message: t.errors.emailNotVerified,
      unconfirmedEmail: "ana@example.com",
    });
  });
});
