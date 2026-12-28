import { afterEach, describe, expect, it, vi } from "vitest";

import { handleArcaConnectionRequest } from "./arca-connection-request";

const request = (authorization?: string) =>
  new Request("https://feudo.example/api/arca/summary", {
    headers: authorization === undefined ? {} : { authorization },
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("handleArcaConnectionRequest", () => {
  it.each([
    ["no header", undefined],
    ["another scheme", "Basic abc"],
    ["no token", "Bearer "],
    ["two tokens", "Bearer abc def"],
  ])("refuses %s with the generic 401, without looking anything up", async (_name, header) => {
    const resolveAppAccess = vi.fn();

    const response = await handleArcaConnectionRequest(request(header), { resolveAppAccess });

    expect(response.status).toBe(401);
    expect(await response.text()).toBe('{"error":"unauthorized"}');
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(resolveAppAccess).not.toHaveBeenCalled();
  });

  it("reads the token whatever the case of the scheme", async () => {
    const resolveAppAccess = vi.fn().mockResolvedValue(null);

    await handleArcaConnectionRequest(request("bearer abc"), { resolveAppAccess });

    expect(resolveAppAccess).toHaveBeenCalledWith("abc", expect.any(Date));
  });

  it("answers a plain 500 on an unexpected failure and logs only the error's name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new TypeError("query failed for token secret-token");

    const response = await handleArcaConnectionRequest(request("Bearer secret-token"), {
      resolveAppAccess: vi.fn().mockRejectedValue(failure),
    });

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('{"error":"unavailable"}');
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(log.mock.calls).toEqual([["arca connection read failed", "TypeError"]]);
  });
});
