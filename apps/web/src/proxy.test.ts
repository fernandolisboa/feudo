import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { config, proxy } from "./proxy";

function nonceOf(policy: string | null): string | undefined {
  return /'nonce-([^']+)'/.exec(policy ?? "")?.[1];
}

describe("proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("redirects a production page on another host to BETTER_AUTH_URL's host", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "https://feudo.filx.app");
    const response = proxy(new NextRequest("https://feudo.vercel.app/transacoes?de=2026-07-06"));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://feudo.filx.app/transacoes?de=2026-07-06",
    );
  });

  it.each([
    ["https://feudo.filx.app/reserva?aba=contas", "https://feudo.filx.app/financas/reserva"],
    ["https://feudo.vercel.app/reserva", "https://feudo.filx.app/financas/reserva"],
    [
      "https://feudo.filx.app/categorizar?aba=vinculos",
      "https://feudo.filx.app/transacoes/vinculos",
    ],
    ["https://feudo.vercel.app/categorias", "https://feudo.filx.app/transacoes/regras"],
  ])("moves the old address %s in one hop", (from, to) => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "https://feudo.filx.app");
    const response = proxy(new NextRequest(from));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(to);
  });

  it("moves an old address outside production too", () => {
    const response = proxy(new NextRequest("https://feudo.test/casa?aba=analista"));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://feudo.test/configuracoes/ia");
  });

  it("serves the page with its policy on the canonical host", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "https://feudo.filx.app");
    const response = proxy(new NextRequest("https://feudo.filx.app/financas/reserva"));
    expect(response.headers.get("location")).toBeNull();
    expect(nonceOf(response.headers.get("content-security-policy"))).toBeDefined();
  });

  it("puts the same nonced policy on the request Next renders and on the response", () => {
    const response = proxy(new NextRequest("https://feudo.test/entrar"));
    const policy = response.headers.get("content-security-policy");
    expect(nonceOf(policy)).toBeDefined();
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });

  it("draws a fresh nonce for every request", () => {
    const first = proxy(new NextRequest("https://feudo.test/entrar"));
    const second = proxy(new NextRequest("https://feudo.test/entrar"));
    expect(nonceOf(first.headers.get("content-security-policy"))).not.toBe(
      nonceOf(second.headers.get("content-security-policy")),
    );
  });

  it.each(["/", "/entrar", "/transacoes", "/bancos/itau", "/convite/abc"])(
    "runs on the page %s",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    },
  );

  it.each([
    "/api/health",
    "/api/cron/sync",
    "/api/auth/sign-in/email",
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/sw.js",
    "/manifest.webmanifest",
    "/favicon.ico",
  ])("skips %s, which renders no page", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });

  it("skips router prefetches", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config,
        url: "/transacoes",
        headers: { "next-router-prefetch": "1" },
      }),
    ).toBe(false);
  });
});
