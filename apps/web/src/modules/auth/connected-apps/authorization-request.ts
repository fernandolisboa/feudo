import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";

import { getAuth } from "../auth";
import { readAuthBaseUrl } from "../env";
import { sanitizeNextPath, withNextPath } from "../next-redirect";
import { TERMS_ACCEPTANCE_ROUTE } from "../terms";
import {
  findConnectedApp,
  isConnectedAppScope,
  OFFLINE_ACCESS_SCOPE,
  type ConnectedAppScope,
} from "./clients";
import {
  AUTHORIZATION_EXPIRED_CODE,
  HOUSEHOLD_CHANGED_CODE,
  SESSION_REQUIRED_CODE,
  TERMS_OUTDATED_CODE,
  VIEWER_CHANGED_CODE,
} from "./guards";

export type AuthorizationSearchParams =
  URLSearchParams | Readonly<Record<string, string | readonly string[] | undefined>>;

const PROVIDER_PARAMETERS = new Set(["sig", "exp"]);
const PROVIDER_PARAMETER_PREFIX = "ba_";
const FORWARDED_HEADERS = ["cookie", "origin", "x-real-ip", "x-forwarded-for", "user-agent"];

function toSearchParams(input: AuthorizationSearchParams): URLSearchParams {
  if (input instanceof URLSearchParams) {
    return new URLSearchParams(input);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    for (const entry of typeof value === "string" ? [value] : (value ?? [])) {
      params.append(key, entry);
    }
  }
  return params;
}

export type AuthorizationRequest = {
  app: { clientId: string; name: string };
  scopes: ConnectedAppScope[];
  oauthQuery: string;
};

export async function readAuthorizationRequest(
  searchParams: AuthorizationSearchParams,
): Promise<AuthorizationRequest | null> {
  const params = toSearchParams(searchParams);
  const oauthQuery = params.toString();
  const { secret } = await getAuth().$context;
  if (!(await verifyOAuthQueryParams(oauthQuery, secret))) {
    return null;
  }
  const app = findConnectedApp(params.get("client_id") ?? "");
  if (!app) {
    return null;
  }
  return {
    app: { clientId: app.clientId, name: app.name },
    scopes: (params.get("scope")?.split(" ") ?? []).filter(isConnectedAppScope),
    oauthQuery,
  };
}

export function resumeAuthorizationPath(searchParams: AuthorizationSearchParams): string | null {
  const params = toSearchParams(searchParams);
  if (!params.has("client_id") || params.get("response_type") !== "code") {
    return null;
  }
  for (const key of [...params.keys()]) {
    if (PROVIDER_PARAMETERS.has(key) || key.startsWith(PROVIDER_PARAMETER_PREFIX)) {
      params.delete(key);
    }
  }
  return sanitizeNextPath(`/api/auth/oauth2/authorize?${params.toString()}`);
}

export type AuthorizationDecision = {
  oauthQuery: string;
  accept: boolean;
  scopes: readonly string[];
  householdId: string;
  viewerId: string;
};

type ConsentResult =
  | { status: "redirect"; url: string }
  | { status: "signed_out" }
  | { status: "terms_required" }
  | { status: "expired" }
  | { status: "household_changed" }
  | { status: "viewer_changed" }
  | { status: "rate_limited" }
  | { status: "failed" };

export type AuthorizationDecisionOutcome = Exclude<
  ConsentResult,
  { status: "signed_out" | "terms_required" }
>;

const consentResponseSchema = z.object({ redirect: z.literal(true), url: z.string().min(1) });
const consentErrorSchema = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  message: z.string().optional(),
});

async function toConsentResult(response: Response): Promise<ConsentResult> {
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && location) {
    return { status: "redirect", url: location };
  }
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = consentResponseSchema.safeParse(payload);
    return parsed.success ? { status: "redirect", url: parsed.data.url } : { status: "failed" };
  }
  if (response.status === 401) {
    return { status: "signed_out" };
  }
  if (response.status === 429) {
    return { status: "rate_limited" };
  }
  const failure = consentErrorSchema.safeParse(payload);
  if (!failure.success) {
    return { status: "failed" };
  }
  const { code, error, message } = failure.data;
  if (code === VIEWER_CHANGED_CODE) {
    return { status: "viewer_changed" };
  }
  if (code === HOUSEHOLD_CHANGED_CODE) {
    return { status: "household_changed" };
  }
  if (code === AUTHORIZATION_EXPIRED_CODE || error === "invalid_signature") {
    return { status: "expired" };
  }
  if (message === SESSION_REQUIRED_CODE) {
    return { status: "signed_out" };
  }
  if (message === TERMS_OUTDATED_CODE) {
    return { status: "terms_required" };
  }
  return { status: "failed" };
}

function acceptedScope(scopes: readonly string[]): string {
  return [...new Set([...scopes, OFFLINE_ACCESS_SCOPE])].join(" ");
}

function resumeFrom(path: string, oauthQuery: string): AuthorizationDecisionOutcome {
  const resume = resumeAuthorizationPath(new URLSearchParams(oauthQuery));
  return { status: "redirect", url: withNextPath(path, resume) };
}

// The consent endpoint runs the authorization again to issue the code, which
// needs a real request: auth.api cannot make this call.
export async function decideAuthorization(
  decision: AuthorizationDecision,
  requestHeaders: Headers,
): Promise<AuthorizationDecisionOutcome> {
  const headers = new Headers({ "content-type": "application/json", accept: "application/json" });
  for (const name of FORWARDED_HEADERS) {
    const value = requestHeaders.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }
  const response = await getAuth().handler(
    new Request(`${readAuthBaseUrl()}/api/auth/oauth2/consent`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        accept: decision.accept,
        oauth_query: decision.oauthQuery,
        household_id: decision.householdId,
        user_id: decision.viewerId,
        ...(decision.accept ? { scope: acceptedScope(decision.scopes) } : {}),
      }),
    }),
  );
  const result = await toConsentResult(response);
  switch (result.status) {
    case "signed_out":
      return resumeFrom("/entrar", decision.oauthQuery);
    case "terms_required":
      return resumeFrom(TERMS_ACCEPTANCE_ROUTE, decision.oauthQuery);
    default:
      return result;
  }
}
