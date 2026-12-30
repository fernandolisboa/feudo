import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import { getAuth } from "../auth";
import { connectedApps } from "../connected-apps/clients";

export const APP = connectedApps({})[0] ?? { clientId: "", redirectUris: [""], scopes: [] };
export const REDIRECT_URI = APP.redirectUris[0] ?? "";
export const AUTH_ORIGIN = "http://localhost:3000";
export const ALL_SCOPES = APP.scopes.join(" ");

let requestCounter = 0;

// A client IP of its own per request, so the per-IP limiter never answers for
// the rule under test.
function nextIp(): string {
  requestCounter += 1;
  return `10.9.${String(Math.floor(requestCounter / 250))}.${String(requestCounter % 250)}`;
}

export function appRequest(
  path: string,
  init: { method?: string; headers?: Headers; body?: string; contentType?: string } = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("x-real-ip", nextIp());
  if (init.contentType) {
    headers.set("content-type", init.contentType);
  }
  return getAuth().handler(
    new Request(`${AUTH_ORIGIN}/api/auth${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body,
    }),
  );
}

export type Pkce = { verifier: string; challenge: string };

export function createPkce(): Pkce {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function authorizeQuery(
  pkce: Pkce,
  overrides: Record<string, string | undefined> = {},
): URLSearchParams {
  const values: Record<string, string | undefined> = {
    response_type: "code",
    client_id: APP.clientId,
    redirect_uri: REDIRECT_URI,
    scope: ALL_SCOPES,
    state: "state-123",
    code_challenge: pkce.challenge,
    code_challenge_method: "S256",
    ...overrides,
  };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      query.set(key, value);
    }
  }
  return query;
}

export async function authorize(query: URLSearchParams, session: Headers): Promise<URL> {
  const headers = new Headers(session);
  headers.set("sec-fetch-mode", "navigate");
  const response = await appRequest(`/oauth2/authorize?${query.toString()}`, { headers });
  const location = response.headers.get("location");
  if (!location) {
    throw new Error(`authorize did not redirect: ${String(response.status)}`);
  }
  return new URL(location, AUTH_ORIGIN);
}

export function postConsent(
  session: Headers,
  body: Record<string, unknown>,
  origin = AUTH_ORIGIN,
): Promise<Response> {
  const headers = new Headers(session);
  headers.set("origin", origin);
  headers.set("accept", "application/json");
  return appRequest("/oauth2/consent", {
    method: "POST",
    headers,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

export function postForm(
  path: string,
  fields: Record<string, string | undefined>,
): Promise<Response> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      body.set(key, value);
    }
  }
  return appRequest(path, {
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: body.toString(),
  });
}

const tokenSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
  scope: z.string(),
});

export type AppTokens = z.infer<typeof tokenSchema>;

export function exchangeCode(
  code: string,
  verifier: string | undefined,
  overrides: Record<string, string | undefined> = {},
): Promise<Response> {
  return postForm("/oauth2/token", {
    grant_type: "authorization_code",
    client_id: APP.clientId,
    redirect_uri: REDIRECT_URI,
    code,
    code_verifier: verifier,
    ...overrides,
  });
}

export function refresh(
  refreshToken: string,
  overrides: Record<string, string | undefined> = {},
): Promise<Response> {
  return postForm("/oauth2/token", {
    grant_type: "refresh_token",
    client_id: APP.clientId,
    refresh_token: refreshToken,
    ...overrides,
  });
}

export async function readTokens(response: Response): Promise<AppTokens> {
  const payload: unknown = await response.json();
  if (!response.ok) {
    throw new Error(`token request failed: ${String(response.status)} ${JSON.stringify(payload)}`);
  }
  return tokenSchema.parse(payload);
}

export async function activeHouseholdOf(session: Headers): Promise<string> {
  const current = await getAuth().api.getSession({ headers: session });
  const householdId = current?.session.activeOrganizationId;
  if (!householdId) {
    throw new Error("no active household in test setup");
  }
  return householdId;
}

export async function userIdOf(session: Headers): Promise<string> {
  const current = await getAuth().api.getSession({ headers: session });
  if (!current) {
    throw new Error("sign-in failed in test setup");
  }
  return current.user.id;
}

export async function createHousehold(session: Headers, name: string): Promise<string> {
  const created = await getAuth().api.createOrganization({
    headers: session,
    body: { name, slug: crypto.randomUUID() },
  });
  return created.id;
}

export async function joinHousehold(session: Headers, householdId: string): Promise<string> {
  const added = await getAuth().api.addMember({
    body: { userId: await userIdOf(session), organizationId: householdId, role: "member" },
  });
  return added.id;
}

export async function startConsent(
  session: Headers,
  overrides: Record<string, string | undefined> = {},
): Promise<{ pkce: Pkce; oauthQuery: string; householdId: string; userId: string }> {
  const pkce = createPkce();
  const page = await authorize(authorizeQuery(pkce, overrides), session);
  if (page.pathname !== "/autorizar") {
    throw new Error(`expected the consent page, got ${page.href}`);
  }
  return {
    pkce,
    oauthQuery: page.searchParams.toString(),
    householdId: await activeHouseholdOf(session),
    userId: await userIdOf(session),
  };
}

export async function issueCode(
  session: Headers,
  scope = ALL_SCOPES,
): Promise<{ code: string; pkce: Pkce }> {
  const { pkce, oauthQuery, householdId, userId } = await startConsent(session);
  const response = await postConsent(session, {
    accept: true,
    scope,
    oauth_query: oauthQuery,
    household_id: householdId,
    user_id: userId,
  });
  const payload = z.object({ url: z.string() }).parse(await response.json());
  const code = new URL(payload.url).searchParams.get("code");
  if (!code) {
    throw new Error(`consent did not issue a code: ${payload.url}`);
  }
  return { code, pkce };
}

export async function connectApp(session: Headers, scope = ALL_SCOPES): Promise<AppTokens> {
  const { code, pkce } = await issueCode(session, scope);
  return readTokens(await exchangeCode(code, pkce.verifier));
}
