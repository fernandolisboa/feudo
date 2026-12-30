import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() =>
  vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
);
const requestMagicLinkMock = vi.hoisted(() => vi.fn());
const getCurrentSessionMock = vi.hoisted(() => vi.fn());
const recordAcceptanceMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./service", () => ({ requestMagicLink: requestMagicLinkMock }));
vi.mock("./session", () => ({ getCurrentSession: getCurrentSessionMock }));
vi.mock("./terms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./terms")>()),
  recordCurrentTermsAcceptance: recordAcceptanceMock,
}));

import { acceptTermsAction, requestMagicLinkAction } from "./actions";

const SAFE = "/api/auth/oauth2/authorize?client_id=arca-preview&response_type=code";
const HOSTILE = ["https://evil.example", "//evil.example", "/api/auth/sign-out"];

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

const idle = { status: "idle" } as const;

beforeEach(() => {
  redirectMock.mockClear();
  requestMagicLinkMock.mockReset().mockResolvedValue({ status: "ok" });
  getCurrentSessionMock.mockReset().mockResolvedValue({ userId: "user-1" });
  recordAcceptanceMock.mockReset();
});

describe("requestMagicLinkAction", () => {
  it("carries a safe destination into the link", async () => {
    await requestMagicLinkAction(idle, form({ email: "person@example.com", next: SAFE }));

    expect(requestMagicLinkMock).toHaveBeenCalledWith(
      "person@example.com",
      expect.anything(),
      SAFE,
    );
  });

  it.each(HOSTILE)("drops %s", async (next) => {
    await requestMagicLinkAction(idle, form({ email: "person@example.com", next }));

    expect(requestMagicLinkMock).toHaveBeenCalledWith(
      "person@example.com",
      expect.anything(),
      null,
    );
  });
});

describe("acceptTermsAction", () => {
  it("goes on to a safe destination", async () => {
    await expect(
      acceptTermsAction(idle, form({ termsAccepted: "on", viewerId: "user-1", next: SAFE })),
    ).rejects.toThrow(`NEXT_REDIRECT:${SAFE}`);
  });

  it.each(HOSTILE)("goes home instead of %s", async (next) => {
    await expect(
      acceptTermsAction(idle, form({ termsAccepted: "on", viewerId: "user-1", next })),
    ).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
  });

  it("keeps the destination through sign-in when the session ended", async () => {
    getCurrentSessionMock.mockResolvedValue(null);

    await expect(
      acceptTermsAction(idle, form({ termsAccepted: "on", viewerId: "user-1", next: SAFE })),
    ).rejects.toThrow(`NEXT_REDIRECT:/entrar?next=${encodeURIComponent(SAFE)}`);
    expect(recordAcceptanceMock).not.toHaveBeenCalled();
  });
});
