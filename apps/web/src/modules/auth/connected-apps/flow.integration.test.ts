import { inspect } from "node:util";

import { betterAuth } from "better-auth";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withTestDb } from "@/platform/db/test/harness";

import { getAuth } from "../auth";
import { buildAuthOptions } from "../options";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  session as sessionTable,
  user,
  verification,
} from "../schema";
import {
  activeHouseholdOf,
  ALL_SCOPES,
  APP,
  authorize,
  authorizeQuery,
  connectApp,
  createHousehold,
  createPkce,
  exchangeCode,
  issueCode,
  postConsent,
  postForm,
  readTokens,
  REDIRECT_URI,
  refresh,
  startConsent,
  AUTH_ORIGIN,
} from "../test/connect-app";
import { signUpVerifiedUser } from "../test/sign-up-verified-user";
import {
  decideAuthorization,
  readAuthorizationRequest,
  resumeAuthorizationPath,
} from "./authorization-request";
import { resolveAppAccess } from "./connection";
import { hashConnectedAppToken } from "./tokens";

import type { Database } from "@/platform/db/client";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

async function member(db: Database, email = "person@example.com"): Promise<Headers> {
  const headers = await signUpVerifiedUser(db, {
    name: "Person",
    email,
    password: "correct-horse",
  });
  await createHousehold(headers, "Casa");
  return headers;
}

function consentBody(
  started: { oauthQuery: string; householdId: string; userId: string },
  scope: string = ALL_SCOPES,
) {
  return {
    accept: true,
    scope,
    oauth_query: started.oauthQuery,
    household_id: started.householdId,
    user_id: started.userId,
  };
}

async function redirectUrl(response: Response): Promise<URL> {
  const payload = (await response.json()) as { url: string };
  return new URL(payload.url, AUTH_ORIGIN);
}

describe("authorizing a connected app (integration)", () => {
  it("issues opaque tokens for the accepted scopes and reads as the member", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const tokens = await connectApp(headers);

      expect(tokens.scope.split(" ").sort()).toEqual(ALL_SCOPES.split(" ").sort());
      expect(tokens.expires_in).toBe(3600);
      expect(tokens.access_token).toMatch(/^[A-Za-z]{32}$/);
      const access = await resolveAppAccess(db, tokens.access_token, new Date());
      expect(access?.session.householdId).toBe(await activeHouseholdOf(headers));
      expect(access?.session.email).toBe("person@example.com");
    });
  });

  it("gives only the scopes the person accepted", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const tokens = await connectApp(headers, "arca.income offline_access");

      expect(tokens.scope).toBe("arca.income offline_access");
      const access = await resolveAppAccess(db, tokens.access_token, new Date());
      expect(access?.scopes).toEqual(["arca.income", "offline_access"]);
    });
  });

  it("sends the person back with access_denied when they refuse, keeping an earlier connection", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      const started = await startConsent(headers);

      const response = await postConsent(headers, {
        accept: false,
        oauth_query: started.oauthQuery,
      });

      const url = await redirectUrl(response);
      expect(`${url.origin}${url.pathname}`).toBe(REDIRECT_URI);
      expect(url.searchParams.get("error")).toBe("access_denied");
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).not.toBeNull();
    });
  });

  it("asks for consent again on a second connection, whatever prompt or max_age say", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      await connectApp(headers);

      for (const overrides of [{}, { prompt: "none" }, { prompt: "login" }, { max_age: "0" }]) {
        const page = await authorize(authorizeQuery(createPkce(), overrides), headers);
        expect(page.pathname).toBe("/autorizar");
        expect(page.searchParams.get("prompt")).toBe("consent");
        expect(page.searchParams.get("max_age")).toBeNull();
      }
    });
  });

  it("replaces the previous connection and its tokens on a new consent", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const first = await connectApp(headers);

      const second = await connectApp(headers, "arca.balances offline_access");

      expect(await db.select().from(oauthConsent)).toHaveLength(1);
      expect(await resolveAppAccess(db, first.access_token, new Date())).toBeNull();
      expect((await refresh(first.refresh_token)).status).toBe(400);
      expect((await resolveAppAccess(db, second.access_token, new Date()))?.scopes).toEqual([
        "arca.balances",
        "offline_access",
      ]);
    });
  });

  it.each([
    ["no data scope", "arca.names offline_access"],
    ["no offline_access", "arca.balances"],
    ["an unknown scope", "arca.balances offline_access openid"],
    ["a doubled space", "arca.balances  offline_access"],
    ["an empty scope", ""],
  ])("refuses a consent with %s on the raw endpoint, keeping the connection", async (_, scope) => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      const started = await startConsent(headers);

      const response = await postConsent(headers, consentBody(started, scope));

      expect(response.status).toBe(400);
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).not.toBeNull();
    });
  });

  it("refuses a scope the authorization did not request", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers, { scope: "arca.balances offline_access" });

      const response = await postConsent(headers, consentBody(started));

      expect(response.status).toBe(400);
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("refuses an acceptance with no scope, no household, claims or a tampered query", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers);
      const body = consentBody(started);
      const tampered = new URLSearchParams(started.oauthQuery);
      tampered.set("redirect_uri", "https://evil.example.com/callback");

      for (const attempt of [
        { ...body, scope: undefined },
        { ...body, household_id: undefined },
        { ...body, user_id: undefined },
        { ...body, claims: "{}" },
        { ...body, oauth_query: tampered.toString() },
        { ...body, oauth_query: undefined },
      ]) {
        expect((await postConsent(headers, attempt)).status).toBe(400);
      }
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("refuses an acceptance from another origin before touching the connection", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      const started = await startConsent(headers);
      // Better Auth skips its origin check under a test runner; turn it back on.
      const options = buildAuthOptions(db);
      const strict = betterAuth({
        ...options,
        advanced: { ...options.advanced, disableOriginCheck: false },
      });
      const post = (origin: string) => {
        const requestHeaders = new Headers(headers);
        requestHeaders.set("origin", origin);
        requestHeaders.set("content-type", "application/json");
        requestHeaders.set("accept", "application/json");
        requestHeaders.set("x-real-ip", "10.8.0.1");
        return strict.handler(
          new Request(`${AUTH_ORIGIN}/api/auth/oauth2/consent`, {
            method: "POST",
            headers: requestHeaders,
            body: JSON.stringify(consentBody(started)),
          }),
        );
      };

      expect((await post("https://evil.example.com")).status).toBe(403);
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).not.toBeNull();
      expect((await post(AUTH_ORIGIN)).status).toBe(200);
    });
  });

  it("refuses an acceptance without a session or with outdated terms", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      const started = await startConsent(headers);
      const body = consentBody(started);

      expect((await postConsent(new Headers(), body)).status).toBe(403);
      await db.update(user).set({ termsVersion: "old" });
      expect((await postConsent(headers, body)).status).toBe(403);

      expect(await resolveAppAccess(db, tokens.access_token, new Date())).not.toBeNull();
    });
  });

  it("refuses with viewer_changed when the person signed in is not the one displayed", async () => {
    await withTestDb(async (db) => {
      const headers = await signUpVerifiedUser(db, {
        name: "Ana",
        email: "viewer-changed@example.com",
        password: "correct-horse",
      });
      await createHousehold(headers, "Casa");
      const started = await startConsent(headers);

      const response = await postConsent(headers, {
        ...consentBody(started),
        user_id: "another-person",
      });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "viewer_changed" });
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("refuses with household_changed when the active household is not the one displayed", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers);

      const response = await postConsent(headers, {
        ...consentBody(started),
        household_id: "another-household",
      });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "household_changed" });
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("refuses a person with no household", async () => {
    await withTestDb(async (db) => {
      const headers = await signUpVerifiedUser(db, {
        name: "Alone",
        email: "alone@example.com",
        password: "correct-horse",
      });
      const page = await authorize(authorizeQuery(createPkce()), headers);

      const response = await postConsent(headers, {
        accept: true,
        scope: ALL_SCOPES,
        oauth_query: page.searchParams.toString(),
        household_id: "anything",
      });

      expect(response.status).toBe(400);
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("issues the code on the first answer even when the session is due for a refresh", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers);
      await db
        .update(sessionTable)
        .set({ expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) });

      const url = await redirectUrl(await postConsent(headers, consentBody(started)));

      expect(url.searchParams.get("code")).not.toBeNull();
    });
  });

  it("sends a signed-out person to sign in with the signed request", async () => {
    await withTestDb(async () => {
      const page = await authorize(authorizeQuery(createPkce()), new Headers());

      expect(page.pathname).toBe("/entrar");
      const resume = resumeAuthorizationPath(page.searchParams);
      expect(resume).toContain("/api/auth/oauth2/authorize?");
      expect(resume).not.toMatch(/[?&](sig|exp|ba_)/);
      expect(resume).toContain("code_challenge=");
    });
  });

  it.each([
    ["another host", "http://evil.example.com:3001/v1/feudo/connection/callback"],
    ["another port", "http://localhost:3002/v1/feudo/connection/callback"],
    ["an extra path", `${REDIRECT_URI}/more`],
    ["an extra query", `${REDIRECT_URI}?next=x`],
    ["a trailing slash", `${REDIRECT_URI}/`],
    ["production's address", "https://arca.filx.app/v1/feudo/connection/callback"],
  ])("never redirects to %s", async (_, redirectUri) => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const page = await authorize(
        authorizeQuery(createPkce(), { redirect_uri: redirectUri }),
        headers,
      );

      expect(page.origin).toBe(AUTH_ORIGIN);
      expect(page.pathname).toBe("/api/auth/error");
    });
  });

  it("does not know production's client", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const page = await authorize(authorizeQuery(createPkce(), { client_id: "arca" }), headers);

      expect(page.searchParams.get("error")).toBe("invalid_client");
    });
  });

  it.each([
    ["no challenge", { code_challenge: undefined, code_challenge_method: undefined }],
    ["no method", { code_challenge_method: undefined }],
    ["the plain method", { code_challenge_method: "plain" }],
  ])("refuses an authorization with %s", async (_, overrides) => {
    await withTestDb(async (db) => {
      const headers = await member(db);

      const page = await authorize(authorizeQuery(createPkce(), overrides), headers);

      expect(page.pathname).not.toBe("/autorizar");
      expect(page.searchParams.get("error")).toBe("invalid_request");
    });
  });

  it("refuses a missing or wrong verifier", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const first = await issueCode(headers);
      expect((await exchangeCode(first.code, undefined)).status).toBe(400);

      const second = await issueCode(headers);
      expect(
        (await exchangeCode(second.code, createPkce().verifier)).status,
      ).toBeGreaterThanOrEqual(400);
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
    });
  });

  it("refuses a reused code and ends the tokens it gave", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const { code, pkce } = await issueCode(headers);
      const tokens = await readTokens(await exchangeCode(code, pkce.verifier));

      const again = await exchangeCode(code, pkce.verifier);

      expect(again.status).toBe(400);
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
    });
  });

  it("refuses a code whose consent was since narrowed", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const wide = await issueCode(headers);
      await issueCode(headers, "arca.income offline_access");

      const response = await exchangeCode(wide.code, wide.pkce.verifier);

      expect(response.status).toBe(400);
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
    });
  });

  it("rotates the refresh token and ends every token when a spent one comes back", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const first = await connectApp(headers);

      const second = await readTokens(await refresh(first.refresh_token));
      expect(second.refresh_token).not.toBe(first.refresh_token);
      const reuse = await refresh(first.refresh_token);

      expect(reuse.status).toBe(400);
      expect((await refresh(second.refresh_token)).status).toBe(400);
      expect(await resolveAppAccess(db, second.access_token, new Date())).toBeNull();
    });
  });

  it("stops refreshing and reading 365 days after the authorization", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      await db
        .update(oauthConsent)
        .set({ createdAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000 - 1000) });

      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      const response = await refresh(tokens.refresh_token);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "invalid_grant" });
    });
  });

  const narrowedOrAged = [
    [
      "366 days old",
      (db: Database) =>
        db
          .update(oauthConsent)
          .set({ createdAt: new Date(Date.now() - 366 * 24 * 60 * 60 * 1000) }),
    ],
    [
      "narrowed",
      (db: Database) => db.update(oauthConsent).set({ scopes: ["arca.income", "offline_access"] }),
    ],
  ] as const;

  describe.each(narrowedOrAged)("with a consent %s", (_, spoil) => {
    it.each([" authorization_code", "authorization_code ", "AUTHORIZATION_CODE", ""])(
      "issues nothing for a code sent as %j",
      async (grantType) => {
        await withTestDb(async (db) => {
          const headers = await member(db);
          const { code, pkce } = await issueCode(headers);
          await spoil(db);

          const response = await exchangeCode(code, pkce.verifier, { grant_type: grantType });

          expect(response.status).toBe(400);
          expect(await response.json()).toMatchObject({ error: "unsupported_grant_type" });
          expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
          expect(await db.select().from(oauthRefreshToken)).toHaveLength(0);
        });
      },
    );

    it.each([" refresh_token", "refresh_token ", "\trefresh_token\n"])(
      "issues nothing for a refresh sent as %j",
      async (grantType) => {
        await withTestDb(async (db) => {
          const headers = await member(db);
          const tokens = await connectApp(headers);
          await spoil(db);

          const response = await refresh(tokens.refresh_token, { grant_type: grantType });

          expect(response.status).toBe(400);
          expect(await response.json()).toMatchObject({ error: "unsupported_grant_type" });
          expect(await db.select().from(oauthAccessToken)).toHaveLength(1);
          expect(await db.select().from(oauthRefreshToken)).toHaveLength(1);
        });
      },
    );
  });

  it.each([
    ["no scope", undefined],
    ["the same scopes", ALL_SCOPES],
    ["the same scopes reordered", ALL_SCOPES.split(" ").reverse().join(" ")],
  ])("rotates on a refresh with %s", async (_, scope) => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const first = await connectApp(headers);

      const second = await readTokens(await refresh(first.refresh_token, { scope }));
      const third = await readTokens(await refresh(second.refresh_token));

      expect(third.refresh_token).not.toBe(second.refresh_token);
      expect(await resolveAppAccess(db, third.access_token, new Date())).not.toBeNull();
    });
  });

  it.each([
    ["a narrower scope", "arca.income offline_access"],
    ["no offline_access", "arca.balances arca.investments arca.income arca.names"],
    ["only one of them", "arca.balances"],
    ["an empty scope", ""],
  ])("refuses a refresh with %s, spending nothing", async (_, scope) => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const first = await connectApp(headers);

      const response = await refresh(first.refresh_token, { scope });

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "invalid_scope" });
      expect(await db.select().from(oauthAccessToken)).toHaveLength(1);
      const second = await readTokens(await refresh(first.refresh_token));
      expect(second.refresh_token).not.toBe(first.refresh_token);
      expect((await refresh(first.refresh_token)).status).toBe(400);
      expect((await refresh(second.refresh_token)).status).toBe(400);
      for (const token of [first.access_token, second.access_token]) {
        expect(await resolveAppAccess(db, token, new Date())).toBeNull();
      }
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
    });
  });

  it("stores only hashes of codes and tokens", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const issued = await issueCode(headers);
      const codeRows = await db.select().from(verification);
      expect(codeRows.map((row) => row.identifier)).toContain(hashConnectedAppToken(issued.code));
      expect(JSON.stringify(codeRows)).not.toContain(issued.code);

      const tokens = await readTokens(await exchangeCode(issued.code, issued.pkce.verifier));

      const stored = JSON.stringify([
        await db.select().from(oauthAccessToken),
        await db.select().from(oauthRefreshToken),
        await db.select().from(oauthConsent),
        await db.select().from(verification),
      ]);
      expect(stored).not.toContain(tokens.access_token);
      expect(stored).not.toContain(tokens.refresh_token);
      expect(stored).toContain(hashConnectedAppToken(tokens.access_token));
      expect(await db.select().from(oauthClient)).toHaveLength(0);
    });
  });

  it("keeps the connection when the person signs out, ending only the access token", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);
      const signOutHeaders = new Headers(headers);

      await getAuth().api.signOut({ headers: signOutHeaders });

      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      const next = await readTokens(await refresh(tokens.refresh_token));
      expect(await resolveAppAccess(db, next.access_token, new Date())).not.toBeNull();
    });
  });

  it("revokes a refresh token and its access token on request", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const tokens = await connectApp(headers);

      const response = await postForm("/oauth2/revoke", {
        client_id: APP.clientId,
        token: tokens.refresh_token,
        token_type_hint: "refresh_token",
      });

      expect(response.status).toBe(200);
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
    });
  });
});

describe("what reaches the logs (integration)", () => {
  it("never carries a code or a token, on success, on replay or on a failure", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const logged: string[] = [];
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
          logged.push(args.map((arg) => inspect(arg, { depth: 8 })).join(" "));
        }),
      );
      const secrets: string[] = [];
      try {
        const { code, pkce } = await issueCode(headers);
        const first = await readTokens(await exchangeCode(code, pkce.verifier));
        const second = await readTokens(await refresh(first.refresh_token));
        expect((await refresh(first.refresh_token)).status).toBe(400);
        expect((await exchangeCode(code, pkce.verifier)).status).toBe(400);

        const third = await connectApp(headers);
        await db.execute(
          sql`create function refuse_issue() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`,
        );
        await db.execute(
          sql`create trigger refuse_issue before insert on oauth_access_token for each row execute function refuse_issue()`,
        );
        const before = logged.length;
        try {
          const pending = await issueCode(headers);
          secrets.push(pending.code);
          expect((await exchangeCode(pending.code, pending.pkce.verifier)).status).toBe(500);
        } finally {
          await db.execute(sql`drop function refuse_issue cascade`);
        }
        expect(logged.length).toBeGreaterThan(before);

        secrets.push(code);
        for (const tokens of [first, second, third]) {
          secrets.push(tokens.access_token, tokens.refresh_token);
        }
      } finally {
        spies.forEach((spy) => {
          spy.mockRestore();
        });
      }

      const output = logged.join("\n");
      expect(secrets.filter((secret) => output.includes(secret))).toEqual([]);
    });
  });
});

describe("the authorization page helpers (integration)", () => {
  it("reads a signed request and decides it as the signed-in person", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers);
      const params = Object.fromEntries(
        [...new Set(new URLSearchParams(started.oauthQuery).keys())].map((key) => {
          const values = new URLSearchParams(started.oauthQuery).getAll(key);
          return [key, values.length === 1 ? values[0] : values];
        }),
      );

      const request = await readAuthorizationRequest(params);
      expect(request?.app).toEqual({ clientId: "arca-preview", name: "Arca" });
      expect(request?.scopes.join(" ")).toBe(ALL_SCOPES);

      const caller = new Headers(headers);
      caller.set("origin", AUTH_ORIGIN);
      const changed = await decideAuthorization(
        {
          oauthQuery: request?.oauthQuery ?? "",
          accept: true,
          scopes: ["arca.balances", "offline_access"],
          householdId: "another",
          viewerId: started.userId,
        },
        caller,
      );
      expect(changed).toEqual({ status: "household_changed" });

      const outcome = await decideAuthorization(
        {
          oauthQuery: request?.oauthQuery ?? "",
          accept: true,
          scopes: ["arca.balances"],
          householdId: started.householdId,
          viewerId: started.userId,
        },
        caller,
      );
      expect(outcome.status).toBe("redirect");
      expect(outcome.status === "redirect" && outcome.url.startsWith(`${REDIRECT_URI}?code=`)).toBe(
        true,
      );
      expect((await db.select().from(oauthConsent))[0]?.scopes).toEqual([
        "arca.balances",
        "offline_access",
      ]);
      const resume = resumeAuthorizationPath(new URLSearchParams(started.oauthQuery));
      expect(
        await decideAuthorization(
          {
            oauthQuery: started.oauthQuery,
            accept: true,
            scopes: ["arca.balances"],
            householdId: started.householdId,
            viewerId: started.userId,
          },
          new Headers({ origin: AUTH_ORIGIN }),
        ),
      ).toEqual({ status: "redirect", url: `/entrar?next=${encodeURIComponent(resume ?? "")}` });

      expect(
        await decideAuthorization(
          {
            oauthQuery: "client_id=arca-preview",
            accept: true,
            scopes: ["arca.balances", "offline_access"],
            householdId: started.householdId,
            viewerId: started.userId,
          },
          caller,
        ),
      ).toEqual({ status: "expired" });
      await db
        .update(user)
        .set({ termsVersion: "old" })
        .where(eq(user.email, "person@example.com"));
      expect(
        await decideAuthorization(
          {
            oauthQuery: started.oauthQuery,
            accept: true,
            scopes: ["arca.balances", "offline_access"],
            householdId: started.householdId,
            viewerId: started.userId,
          },
          caller,
        ),
      ).toEqual({
        status: "redirect",
        url: `/aceitar-termos?next=${encodeURIComponent(resume ?? "")}`,
      });
    });
  });

  it("reads nothing from an unsigned or altered request", async () => {
    await withTestDb(async (db) => {
      const headers = await member(db);
      const started = await startConsent(headers);
      const altered = new URLSearchParams(started.oauthQuery);
      altered.append("scope", "arca.names");

      expect(await readAuthorizationRequest(altered)).toBeNull();
      expect(await readAuthorizationRequest(authorizeQuery(createPkce()))).toBeNull();
      expect(resumeAuthorizationPath({ next: "/convite/abc" })).toBeNull();
    });
  });
});
