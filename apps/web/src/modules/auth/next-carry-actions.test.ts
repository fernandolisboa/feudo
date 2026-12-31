import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() =>
  vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
);
const service = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("./service", () => service);

import { requestPasswordResetAction, resetPasswordAction } from "./actions";
import { initialActionState } from "@/lib/action-state";

const next = "/convite/abc123";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  service.requestPasswordReset.mockReset().mockResolvedValue({ status: "ok" });
  service.resetPassword.mockReset().mockResolvedValue({ status: "ok" });
});

describe("password reset with a place to come back to", () => {
  it("asks for the link with it", async () => {
    await requestPasswordResetAction(initialActionState, form({ email: "ana@example.com", next }));

    expect(service.requestPasswordReset).toHaveBeenCalledWith(
      "ana@example.com",
      expect.any(Headers),
      next,
    );
  });

  it("confirms the new password at sign-in and keeps it", async () => {
    const data = form({ token: "tok", newPassword: "correct-horse", next });

    await expect(resetPasswordAction(initialActionState, data)).rejects.toThrow(
      `NEXT_REDIRECT:/entrar?senha=redefinida&next=${encodeURIComponent(next)}`,
    );
  });

  it("marks whose password was saved without naming them", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-for-tests");
    service.resetPassword.mockResolvedValue({ status: "ok", userId: "user-a" });
    const data = form({ token: "tok", newPassword: "correct-horse" });

    await expect(resetPasswordAction(initialActionState, data)).rejects.toThrow(
      /^NEXT_REDIRECT:\/entrar\?senha=redefinida&prova=[\w-]+\.[\w-]+$/,
    );
    expect(redirectMock.mock.lastCall?.[0]).not.toContain("user-a");
    vi.unstubAllEnvs();
  });

  it("drops a destination outside the app", async () => {
    const data = form({ token: "tok", newPassword: "correct-horse", next: "//evil.example" });

    await expect(resetPasswordAction(initialActionState, data)).rejects.toThrow(
      /^NEXT_REDIRECT:\/entrar\?senha=redefinida$/,
    );
  });
});
