import { cookies } from "next/headers";
import { isAPIError } from "better-auth/api";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import type { z } from "zod";

import type { SimpleOutcome } from "@/lib/outcome";
import { getAuth } from "./auth";
import { readConfirmationToken } from "./confirmation-token";
import { readAuthBaseUrl } from "./env";
import { TERMS_VERSION } from "./terms";
import type { confirmEmailFormSchema } from "./validation";
import { withNextPath } from "./next-redirect";

const AUTH_BASE_PATH = "/api/auth";

function logAuthHandlerError(error: unknown): void {
  console.error(
    "auth handler request failed",
    error instanceof Error ? error.name : "UnknownError",
  );
}

function buildAuthRequest(path: string, body: unknown, requestHeaders: Headers): Request {
  const url = new URL(`${AUTH_BASE_PATH}${path}`, readAuthBaseUrl());
  const headers = new Headers(requestHeaders);
  headers.set("content-type", "application/json");
  return new Request(url, { method: "POST", headers, body: JSON.stringify(body) });
}

// nextCookies() only bridges auth.api.* calls; getAuth().handler() flags its
// context as router-driven and the plugin skips it. We go through the handler
// on purpose (docs/runbooks/auth.md) so the DB-backed rate limiter runs, so we
// bridge the cookies ourselves instead.
async function applyResponseCookies(response: Response): Promise<void> {
  const setCookieValues = response.headers.getSetCookie();
  if (setCookieValues.length === 0) {
    return;
  }

  let cookieStore: Awaited<ReturnType<typeof cookies>>;
  try {
    cookieStore = await cookies();
  } catch (error) {
    if (error instanceof Error && error.message.includes("outside a request scope")) {
      return;
    }
    throw error;
  }

  for (const setCookie of setCookieValues) {
    for (const [name, attributes] of parseSetCookieHeader(setCookie)) {
      try {
        cookieStore.set(name, attributes.value, toCookieOptions(attributes));
      } catch (error) {
        logCookieStoreError(name, error);
      }
    }
  }
}

function logCookieStoreError(cookieName: string, error: unknown): void {
  console.error(
    "auth handler failed to persist a cookie",
    cookieName,
    error instanceof Error ? error.name : "UnknownError",
  );
}

async function callAuthHandler(
  path: string,
  body: unknown,
  requestHeaders: Headers,
): Promise<Response | undefined> {
  try {
    const response = await getAuth().handler(buildAuthRequest(path, body, requestHeaders));
    await applyResponseCookies(response);
    return response;
  } catch (error) {
    logAuthHandlerError(error);
    return undefined;
  }
}

async function readJson<T>(response: Response): Promise<T | undefined> {
  try {
    return (await response.json()) as T;
  } catch {
    return undefined;
  }
}

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  termsAccepted: boolean;
};

export type SignUpOutcome = SimpleOutcome<
  | "ok"
  | "terms_not_accepted"
  | "registration_closed"
  | "invite_required"
  | "rate_limited"
  | "sign_up_failed"
>;

// next is appended, not inserted, so every existing two-argument call site
// (most of this module's own integration tests) keeps compiling unchanged;
// only the one caller that has a validated post-invite destination
// (auth/actions.ts's signUpAction) passes it.
export async function signUp(
  input: SignUpInput,
  requestHeaders: Headers,
  next?: string | null,
): Promise<SignUpOutcome> {
  if (!input.termsAccepted) {
    return { status: "terms_not_accepted" };
  }

  const response = await callAuthHandler(
    "/sign-up/email",
    {
      name: input.name,
      email: input.email,
      password: input.password,
      termsVersion: TERMS_VERSION,
      callbackURL: next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar",
    },
    requestHeaders,
  );

  if (!response) {
    return { status: "sign_up_failed" };
  }

  if (response.status === 429) {
    return { status: "rate_limited" };
  }

  if (!response.ok) {
    const body = await readJson<{ message?: string }>(response);
    if (body?.message === "registration_closed") {
      return { status: "registration_closed" };
    }
    if (body?.message === "invite_required") {
      return { status: "invite_required" };
    }
    if (body?.message === "terms_not_accepted") {
      return { status: "terms_not_accepted" };
    }
    return { status: "sign_up_failed" };
  }

  const body = await readJson<{ user?: { id?: string } }>(response);
  if (!body?.user?.id) {
    return { status: "sign_up_failed" };
  }
  return { status: "ok" };
}

export type SignInInput = { email: string; password: string };

export type SignInOutcome = SimpleOutcome<
  "ok" | "invalid_credentials" | "email_not_verified" | "rate_limited" | "failed"
>;

export async function signIn(input: SignInInput, requestHeaders: Headers): Promise<SignInOutcome> {
  const response = await callAuthHandler("/sign-in/email", input, requestHeaders);

  if (!response) {
    return { status: "failed" };
  }

  if (response.status === 429) {
    return { status: "rate_limited" };
  }

  // Better Auth answers EMAIL_NOT_VERIFIED only after the password matched, and
  // confirmEmail below relies on that: no other refusal may read as it.
  if (response.status === 403) {
    const body = await readJson<{ code?: string }>(response);
    return { status: body?.code === "EMAIL_NOT_VERIFIED" ? "email_not_verified" : "failed" };
  }

  if (!response.ok) {
    return { status: response.status >= 500 ? "failed" : "invalid_credentials" };
  }

  return { status: "ok" };
}

export type ConfirmEmailInput = z.infer<typeof confirmEmailFormSchema>;

export type ConfirmEmailOutcome = SimpleOutcome<
  | "signed_in"
  | "confirmed_without_session"
  | "invalid_credentials"
  | "invalid_token"
  | "rate_limited"
  | "failed"
>;

export async function confirmEmail(
  { token, password }: ConfirmEmailInput,
  requestHeaders: Headers,
): Promise<ConfirmEmailOutcome> {
  const claims = await readConfirmationToken(token);
  if (!claims) {
    return { status: "invalid_token" };
  }
  const credentials = { email: claims.email, password };

  const attempt = await signIn(credentials, requestHeaders);
  if (attempt.status !== "email_not_verified") {
    return { status: attempt.status === "ok" ? "signed_in" : attempt.status };
  }

  try {
    await getAuth().api.verifyEmail({ query: { token } });
  } catch (error) {
    if (isAPIError(error)) {
      return { status: "invalid_token" };
    }
    logAuthHandlerError(error);
    return { status: "failed" };
  }

  // Not through the handler: the limiter already counted this password attempt,
  // and nextCookies() writes the session cookie for auth.api calls.
  try {
    await getAuth().api.signInEmail({ body: credentials, headers: requestHeaders });
  } catch (error) {
    logAuthHandlerError(error);
    return { status: "confirmed_without_session" };
  }
  return { status: "signed_in" };
}

export type RequestEmailFlowOutcome = SimpleOutcome<"ok" | "rate_limited" | "failed">;

function mapSimpleResponse(response: Response | undefined): RequestEmailFlowOutcome {
  if (!response) {
    return { status: "failed" };
  }
  if (response.status === 429) {
    return { status: "rate_limited" };
  }
  if (!response.ok) {
    return { status: "failed" };
  }
  return { status: "ok" };
}

// Shared by every flow that only ever emails a single-use link (resend
// verification, request magic link, request password reset): same request
// shape, same three-way outcome mapping. The timing floor that equalizes a
// known and an unknown email's response time lives in the Better Auth
// `hooks.after` (options.ts, timing-floor.ts), not here, so it also covers a
// direct HTTP call to /api/auth/* that skips this wrapper entirely.
async function requestEmailFlow(
  path: string,
  body: unknown,
  requestHeaders: Headers,
): Promise<RequestEmailFlowOutcome> {
  const response = await callAuthHandler(path, body, requestHeaders);
  return mapSimpleResponse(response);
}

export async function resendVerification(
  email: string,
  requestHeaders: Headers,
  next?: string | null,
): Promise<RequestEmailFlowOutcome> {
  // With a session, Better Auth only resends to that session's own email.
  const signedOutHeaders = new Headers(requestHeaders);
  signedOutHeaders.delete("cookie");
  signedOutHeaders.delete("authorization");
  return requestEmailFlow(
    "/send-verification-email",
    { email, callbackURL: next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar" },
    signedOutHeaders,
  );
}

export type SignOutOutcome = SimpleOutcome<"ok" | "failed">;

// Better Auth's /sign-out handler returns 200 even when deleteSession fails
// (it only logs), so a 2xx alone over-promises. Re-checking the session with
// the request's original headers confirms the cookie the client still holds
// no longer resolves before this reports success.
export async function signOut(requestHeaders: Headers): Promise<SignOutOutcome> {
  const response = await callAuthHandler("/sign-out", {}, requestHeaders);
  if (!response || !response.ok) {
    return { status: "failed" };
  }

  try {
    const session = await getAuth().api.getSession({
      headers: requestHeaders,
      query: { disableRefresh: true },
    });
    if (session) {
      return { status: "failed" };
    }
  } catch {
    return { status: "failed" };
  }

  return { status: "ok" };
}

export async function requestMagicLink(
  email: string,
  requestHeaders: Headers,
  next?: string | null,
): Promise<RequestEmailFlowOutcome> {
  return requestEmailFlow(
    "/sign-in/magic-link",
    {
      email,
      callbackURL: next ?? "/",
      errorCallbackURL: withNextPath("/entrar/link-magico", next),
    },
    requestHeaders,
  );
}

export async function requestPasswordReset(
  email: string,
  requestHeaders: Headers,
  next?: string | null,
): Promise<RequestEmailFlowOutcome> {
  return requestEmailFlow(
    "/request-password-reset",
    { email, redirectTo: withNextPath("/redefinir-senha", next) },
    requestHeaders,
  );
}

export type ResetPasswordInput = { token: string; newPassword: string };

export type ResetPasswordOutcome =
  | { status: "ok"; userId: string | null }
  | { status: "invalid_token" }
  | { status: "rate_limited" }
  | { status: "failed" };

// Read before the reset consumes the link. A failure only costs the sign-in
// screen its shorter message.
async function userIdOfResetLink(token: string): Promise<string | null> {
  try {
    const { internalAdapter } = await getAuth().$context;
    const verification = await internalAdapter.findVerificationValue(`reset-password:${token}`);
    return verification?.value ?? null;
  } catch {
    return null;
  }
}

export async function resetPassword(
  input: ResetPasswordInput,
  requestHeaders: Headers,
): Promise<ResetPasswordOutcome> {
  const userId = await userIdOfResetLink(input.token);
  const response = await callAuthHandler("/reset-password", input, requestHeaders);

  if (!response) {
    return { status: "failed" };
  }

  if (response.status === 429) {
    return { status: "rate_limited" };
  }

  if (!response.ok) {
    const body = await readJson<{ code?: string }>(response);
    if (body?.code === "INVALID_TOKEN") {
      return { status: "invalid_token" };
    }
    return { status: "failed" };
  }

  return { status: "ok", userId };
}
