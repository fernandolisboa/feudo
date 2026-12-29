import { describe, expect, it } from "vitest";

import { sanitizeNextPath, withNextPath } from "./next-redirect";

describe("sanitizeNextPath", () => {
  it("accepts a well-formed invite path", () => {
    expect(sanitizeNextPath("/convite/abc123_-XYZ")).toBe("/convite/abc123_-XYZ");
  });

  it("rejects a protocol-relative path (open redirect)", () => {
    expect(sanitizeNextPath("//evil.example.com")).toBeNull();
  });

  it("rejects an absolute URL", () => {
    expect(sanitizeNextPath("https://evil.example.com/convite/abc")).toBeNull();
  });

  it("rejects a path that tries to traverse out of /convite", () => {
    expect(sanitizeNextPath("/convite/../x")).toBeNull();
  });

  it("rejects an empty or missing value", () => {
    expect(sanitizeNextPath("")).toBeNull();
    expect(sanitizeNextPath(null)).toBeNull();
    expect(sanitizeNextPath(undefined)).toBeNull();
  });

  it("rejects any other route on the app", () => {
    expect(sanitizeNextPath("/")).toBeNull();
    expect(sanitizeNextPath("/casa")).toBeNull();
  });

  it("rejects percent-encoded and query/fragment variants of an open redirect or traversal", () => {
    expect(sanitizeNextPath("%2F%2Fevil.com")).toBeNull();
    expect(sanitizeNextPath("/convite/abc%2F..%2Fx")).toBeNull();
    expect(sanitizeNextPath("%252Fconvite%252Fx")).toBeNull();
    expect(sanitizeNextPath("/convite/abc?x=1")).toBeNull();
    expect(sanitizeNextPath("/convite/abc#f")).toBeNull();
  });

  it("accepts the authorization of a connected app with its query", () => {
    const path =
      "/api/auth/oauth2/authorize?client_id=arca&scope=arca.balances+offline_access&state=a%2Fb";
    expect(sanitizeNextPath(path)).toBe(path);
  });

  it.each([
    "//evil.example.com/api/auth/oauth2/authorize?a=1",
    "https://evil.example.com/api/auth/oauth2/authorize?a=1",
    "/api/auth/oauth2/authorize",
    "/api/auth/oauth2/authorize?",
    "/api/auth/oauth2/authorize/../token?a=1",
    "/api/auth/oauth2/token?a=1",
    "/api/auth/oauth2/authorize?a=//evil.example.com",
    "/api/auth/oauth2/authorize?a=\\evil",
    "/api/auth/oauth2/authorize?a=@evil",
    "/api/auth/oauth2/authorize?a=1\n",
    "/api/auth/oauth2/authorize?a=1\r\nSet-Cookie:x",
    "/api/auth/oauth2/authorize?a=1#f",
    `/api/auth/oauth2/authorize?a=${"x".repeat(2048)}`,
  ])("rejects %j", (path) => {
    expect(sanitizeNextPath(path)).toBeNull();
  });
});

describe("withNextPath", () => {
  it.each([
    ["/entrar", "/entrar?next=%2Fconvite%2Fabc"],
    ["/entrar?confirmado=1", "/entrar?confirmado=1&next=%2Fconvite%2Fabc"],
  ])("adds the destination to %s", (path, expected) => {
    expect(withNextPath(path, "/convite/abc")).toBe(expected);
    expect(withNextPath(path, null)).toBe(path);
  });
});
