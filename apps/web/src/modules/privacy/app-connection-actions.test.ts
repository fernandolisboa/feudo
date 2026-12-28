import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  decideAuthorization: vi.fn(),
  disconnectApp: vi.fn(),
  getCurrentSession: vi.fn(),
}));
const revalidatePathMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  ...auth,
}));

import { decideAppConnectionAction, disconnectAppAction } from "./actions";
import { t } from "./strings";

const decision = {
  oauthQuery: "response_type=code&client_id=arca-preview&sig=s",
  householdId: "h-1",
  accept: true,
  scopes: ["arca.balances"],
};
const resume = encodeURIComponent(
  "/api/auth/oauth2/authorize?response_type=code&client_id=arca-preview",
);

beforeEach(() => {
  auth.decideAuthorization.mockReset();
  auth.disconnectApp.mockReset();
  auth.getCurrentSession.mockReset().mockResolvedValue({ userId: "user-1" });
  revalidatePathMock.mockReset();
});

describe("decideAppConnectionAction", () => {
  it.each([[[]], [["arca.names"]]])(
    "refuses to authorize %j, which reads nothing",
    async (scopes) => {
      expect(await decideAppConnectionAction({ ...decision, scopes })).toEqual({
        status: "error",
        message: t.arcaConsent.noData,
      });
      expect(auth.decideAuthorization).not.toHaveBeenCalled();
    },
  );

  it("refuses input of another shape", async () => {
    expect(await decideAppConnectionAction({ accept: "yes" })).toEqual({
      status: "error",
      message: t.arcaConsent.failed,
    });
  });

  it("adds offline access to what was ticked and leaves for the app", async () => {
    auth.decideAuthorization.mockResolvedValue({
      status: "redirect",
      url: "http://localhost:3001/callback?code=c",
    });

    await expect(decideAppConnectionAction(decision)).rejects.toThrow(
      "NEXT_REDIRECT:http://localhost:3001/callback?code=c",
    );
    expect(auth.decideAuthorization).toHaveBeenCalledWith(
      { ...decision, scopes: ["arca.balances", "offline_access"] },
      expect.anything(),
    );
  });

  it("refuses with nothing ticked", async () => {
    auth.decideAuthorization.mockResolvedValue({ status: "redirect", url: "http://app/denied" });

    await expect(
      decideAppConnectionAction({ ...decision, accept: false, scopes: [] }),
    ).rejects.toThrow("NEXT_REDIRECT:http://app/denied");
  });

  it.each([
    ["signed_out", `/entrar?next=${resume}`],
    ["terms_required", `/aceitar-termos?next=${resume}`],
  ])("sends %s on its way and back", async (status, target) => {
    auth.decideAuthorization.mockResolvedValue({ status });

    await expect(decideAppConnectionAction(decision)).rejects.toThrow(`NEXT_REDIRECT:${target}`);
  });

  it.each([
    ["expired", t.arcaConsent.expired],
    ["household_changed", t.arcaConsent.householdChanged],
    ["rate_limited", t.arcaConsent.rateLimited],
    ["failed", t.arcaConsent.failed],
  ])("says what happened on %s", async (status, message) => {
    auth.decideAuthorization.mockResolvedValue({ status });

    expect(await decideAppConnectionAction(decision)).toEqual({ status: "error", message });
    expect(revalidatePathMock).toHaveBeenCalledTimes(status === "household_changed" ? 1 : 0);
  });
});

describe("disconnectAppAction", () => {
  it("disconnects the signed-in person's app and refreshes the screen", async () => {
    expect((await disconnectAppAction()).status).toBe("success");
    expect(auth.disconnectApp).toHaveBeenCalledWith(expect.anything(), { userId: "user-1" });
    expect(revalidatePathMock).toHaveBeenCalledWith("/configuracoes/privacidade");
  });

  it("disconnects nothing without a session", async () => {
    auth.getCurrentSession.mockResolvedValue(null);

    expect((await disconnectAppAction()).status).toBe("error");
    expect(auth.disconnectApp).not.toHaveBeenCalled();
  });

  it("says when it could not", async () => {
    auth.disconnectApp.mockRejectedValue(new Error("down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await disconnectAppAction()).toEqual({
      status: "error",
      message: t.arcaConnection.failed,
    });
    consoleError.mockRestore();
  });
});
