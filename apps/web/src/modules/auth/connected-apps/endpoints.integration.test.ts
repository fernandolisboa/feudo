import { oauthProvider } from "@better-auth/oauth-provider";
import { beforeEach, describe, expect, it } from "vitest";

import { withTestDb } from "@/platform/db/test/harness";

import { oauthAccessToken } from "../schema";
import {
  APP,
  appRequest,
  authorizeQuery,
  AUTH_ORIGIN,
  connectApp,
  createHousehold,
  createPkce,
  exchangeCode,
  issueCode,
  postForm,
} from "../test/connect-app";
import { signUpVerifiedUser } from "../test/sign-up-verified-user";

import type { Database } from "@/platform/db/client";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

const OPEN = ["/oauth2/authorize", "/oauth2/consent", "/oauth2/token", "/oauth2/revoke"] as const;

// Pinned on purpose: an upgrade that registers one more endpoint fails here
// until someone decides whether it stays closed.
const EXPECTED_ENDPOINTS = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/openid-configuration",
  "/admin/oauth2/create-client",
  "/admin/oauth2/resources",
  "/admin/oauth2/resources",
  "/admin/oauth2/resources/:identifier",
  "/admin/oauth2/resources/:identifier",
  "/admin/oauth2/resources/:identifier",
  "/admin/oauth2/resources/:identifier/clients/:client_id",
  "/admin/oauth2/resources/:identifier/clients/:client_id",
  "/admin/oauth2/update-client",
  "/oauth2/authorize",
  "/oauth2/client/rotate-keys",
  "/oauth2/client/rotate-secret",
  "/oauth2/consent",
  "/oauth2/continue",
  "/oauth2/create-client",
  "/oauth2/delete-client",
  "/oauth2/delete-consent",
  "/oauth2/end-session",
  "/oauth2/end-session/confirm",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/introspect",
  "/oauth2/public-client",
  "/oauth2/public-client-prelogin",
  "/oauth2/register",
  "/oauth2/revoke",
  "/oauth2/token",
  "/oauth2/update-client",
  "/oauth2/update-consent",
  "/oauth2/userinfo",
];

type Endpoint = { path: string; method: string; contentType: string };

function registeredEndpoints(): Endpoint[] {
  const plugin = oauthProvider({
    loginPage: "/entrar",
    consentPage: "/autorizar",
    disableJwtPlugin: true,
  });
  return Object.values(plugin.endpoints).flatMap((endpoint) => {
    const { method, metadata } = endpoint.options as {
      method: string | string[];
      metadata?: { allowedMediaTypes?: string[] };
    };
    // The router refuses another media type before any hook, with a 415.
    const contentType = metadata?.allowedMediaTypes?.[0] ?? "application/json";
    return [method].flat().map((entry) => ({ path: endpoint.path, method: entry, contentType }));
  });
}

async function member(db: Database): Promise<Headers> {
  const headers = await signUpVerifiedUser(db, {
    name: "Person",
    email: "person@example.com",
    password: "correct-horse",
  });
  await createHousehold(headers, "Casa");
  return headers;
}

describe("the provider endpoints this flow does not use (integration)", () => {
  it("registers exactly the endpoints listed here", () => {
    const plugin = oauthProvider({
      loginPage: "/entrar",
      consentPage: "/autorizar",
      disableJwtPlugin: true,
    });

    expect(
      Object.values(plugin.endpoints)
        .map((endpoint) => endpoint.path)
        .sort(),
    ).toEqual(EXPECTED_ENDPOINTS);
  });

  it("answers 404 for every one of them, signed in or not", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      headers.set("origin", AUTH_ORIGIN);
      const closed = registeredEndpoints().filter(
        (endpoint) => !(OPEN as readonly string[]).includes(endpoint.path),
      );

      for (const { path, method, contentType } of closed) {
        for (const session of [headers, new Headers()]) {
          const url = path.replace(":identifier", "x").replace(":client_id", APP.clientId);
          const response = await appRequest(url, {
            method,
            headers: session,
            contentType: method === "GET" ? undefined : contentType,
            body: method === "GET" ? undefined : contentType.endsWith("json") ? "{}" : "a=b",
          });
          expect(response.status, `${method} ${path}`).toBe(404);
        }
      }
    });
  });

  it.each([
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-authorization-server/",
    "/.well-known/oauth-authorization-server/api/auth",
    "/.well-known/openid-configuration",
  ])("does not publish %s", async (path) => {
    await withTestDb(async () => {
      expect((await appRequest(path)).status).toBe(404);
      expect((await appRequest(path, { method: "HEAD" })).status).toBe(404);
    });
  });

  it("takes authorize over GET only", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      headers.set("origin", AUTH_ORIGIN);

      const response = await appRequest("/oauth2/authorize", {
        method: "POST",
        headers,
        contentType: "application/x-www-form-urlencoded",
        body: authorizeQuery(createPkce()).toString(),
      });

      expect(response.status).toBe(404);
    });
  });

  it("refuses resource indicators at authorize and token without reaching their tables", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const query = authorizeQuery(createPkce(), { resource: "https://api.example.com" });
      const page = await appRequest(`/oauth2/authorize?${query.toString()}`, { headers });
      expect(page.status).toBe(400);
      expect(await page.json()).toMatchObject({ error: "invalid_target" });

      const { code, pkce } = await issueCode(headers);
      const exchange = await exchangeCode(code, pkce.verifier, {
        resource: "https://api.example.com",
      });
      expect(exchange.status).toBe(400);
      expect(await exchange.json()).toMatchObject({ error: "invalid_target" });

      const tokens = await connectApp(headers);
      const refreshed = await postForm("/oauth2/token", {
        grant_type: "refresh_token",
        client_id: APP.clientId,
        refresh_token: tokens.refresh_token,
        resource: "https://api.example.com",
      });
      expect(refreshed.status).toBe(400);
    });
  });

  it("refuses client assertions and other grants", async () => {
    await withTestDb(async (db) => {
      await member(db);

      for (const path of ["/oauth2/token", "/oauth2/revoke"]) {
        const response = await postForm(path, {
          grant_type: "refresh_token",
          token: "x",
          client_assertion: "a.b.c",
          client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        });
        expect(response.status).toBe(400);
      }
      const clientCredentials = await postForm("/oauth2/token", {
        grant_type: "client_credentials",
        client_id: APP.clientId,
      });
      expect(clientCredentials.status).toBe(400);
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
    });
  });
});
