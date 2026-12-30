import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { GenericEndpointContext } from "better-auth";
import { APIError, getSessionFromCtx } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Database } from "@/platform/db/client";
import { resolveHouseholdId } from "../active-household";
import type { AuthEnv } from "../env";
import { oauthConsent, oauthRefreshToken, verification } from "../schema";
import { TERMS_VERSION } from "../terms";
import {
  ARCA_DATA_SCOPES,
  findConnectedApp,
  isConnectedAppScope,
  OFFLINE_ACCESS_SCOPE,
} from "./clients";
import { findLiveConsentScopes, type ConnectionKey } from "./connection";
import { hashConnectedAppToken } from "./tokens";

export const HOUSEHOLD_CHANGED_CODE = "household_changed";
export const VIEWER_CHANGED_CODE = "viewer_changed";
export const AUTHORIZATION_EXPIRED_CODE = "authorization_expired";
export const SESSION_REQUIRED_CODE = "session_required";
export const TERMS_OUTDATED_CODE = "terms_outdated";

const AUTHORIZE_PATH = "/oauth2/authorize";
const CONSENT_PATH = "/oauth2/consent";
const TOKEN_PATH = "/oauth2/token";
const REVOKE_PATH = "/oauth2/revoke";
const OPEN_PATHS: ReadonlySet<string> = new Set([
  AUTHORIZE_PATH,
  CONSENT_PATH,
  TOKEN_PATH,
  REVOKE_PATH,
]);

const GRANT_TYPES: ReadonlySet<unknown> = new Set(["authorization_code", "refresh_token"]);

const bodySchema = z.record(z.string(), z.unknown()).catch({});

const authorizationCodeSchema = z.object({
  type: z.literal("authorization_code"),
  userId: z.string(),
  referenceId: z.string(),
  query: z.object({ client_id: z.string(), scope: z.string() }),
});

function oauthError(error: string, description: string): APIError {
  return new APIError("BAD_REQUEST", { error, error_description: description });
}

function invalidGrant(): APIError {
  return oauthError("invalid_grant", "invalid grant");
}

// consent re-enters authorize inside its own request, so the URL the client
// asked for tells the two apart. Anything that is not that exact re-entry is
// treated as coming from outside, so an odd spelling of the path never skips
// the question.
function isConsentReentry(ctx: GenericEndpointContext): boolean {
  return (
    ctx.request !== undefined &&
    new URL(ctx.request.url).pathname === `${new URL(ctx.context.baseURL).pathname}${CONSENT_PATH}`
  );
}

function forceConsent(ctx: GenericEndpointContext): void {
  if (ctx.request?.method !== "GET") {
    throw new APIError("NOT_FOUND");
  }
  // Changed in place: a context returned by a hook is merged over the
  // original, which would bring max_age back.
  const query = (ctx.query ?? {}) as Record<string, unknown>;
  if (query.resource !== undefined) {
    throw oauthError("invalid_target", "resource indicators are not supported");
  }
  query.prompt = "consent";
  delete query.max_age;
  ctx.query = query;
}

function refuseUnsupportedCredentials(body: Record<string, unknown>): void {
  if (body.client_assertion !== undefined || body.client_assertion_type !== undefined) {
    throw oauthError("invalid_client", "client assertions are not supported");
  }
}

async function assertLiveConnection(
  db: Database,
  key: ConnectionKey,
  scopes: readonly string[],
): Promise<void> {
  const consented = await findLiveConsentScopes(db, key, new Date());
  if (!consented || !scopes.every((scope) => consented.includes(scope))) {
    throw invalidGrant();
  }
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isSameScopeSet(requested: unknown, stored: readonly string[]): boolean {
  if (typeof requested !== "string") {
    return false;
  }
  const asked = new Set(requested.split(" "));
  const held = new Set(stored);
  return asked.size === held.size && [...asked].every((scope) => held.has(scope));
}

// A code or refresh token that is not found, or already revoked, is left to
// the plugin: that is where it cleans up after a replay.
async function assertGrantStillConnected(
  db: Database,
  body: Record<string, unknown>,
): Promise<void> {
  if (body.grant_type === "authorization_code" && typeof body.code === "string") {
    const [row] = await db
      .select({ value: verification.value })
      .from(verification)
      .where(eq(verification.identifier, hashConnectedAppToken(body.code)));
    if (!row) {
      return;
    }
    const code = authorizationCodeSchema.safeParse(parseJson(row.value));
    if (!code.success) {
      throw invalidGrant();
    }
    await assertLiveConnection(
      db,
      {
        clientId: code.data.query.client_id,
        userId: code.data.userId,
        householdId: code.data.referenceId,
      },
      code.data.query.scope.split(" "),
    );
  }
  if (body.grant_type === "refresh_token" && typeof body.refresh_token === "string") {
    const [row] = await db
      .select({
        clientId: oauthRefreshToken.clientId,
        userId: oauthRefreshToken.userId,
        householdId: oauthRefreshToken.referenceId,
        revoked: oauthRefreshToken.revoked,
        scopes: oauthRefreshToken.scopes,
      })
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.token, hashConnectedAppToken(body.refresh_token)));
    if (!row || row.revoked) {
      return;
    }
    // A narrower refresh would store a token without offline_access, which
    // never rotates and whose access tokens outlive the reuse teardown.
    if (body.scope !== undefined && !isSameScopeSet(body.scope, row.scopes)) {
      throw oauthError("invalid_scope", "a refresh keeps the scopes of the connection");
    }
    await assertLiveConnection(db, row, row.scopes);
  }
}

// Everything the plugin would refuse about an acceptance is refused here
// first, because the previous connection is deleted before the plugin runs.
async function replaceConnectionOnAccept(
  ctx: GenericEndpointContext,
  db: Database,
  env: AuthEnv,
): Promise<void> {
  const body = bodySchema.parse(ctx.body);
  // disableRefresh: a refreshed session cookie makes the plugin start the
  // authorization over, and the person would be asked a second time. The
  // endpoint reuses the session read here.
  const current = await getSessionFromCtx<Record<string, unknown>, Record<string, unknown>>(ctx, {
    disableRefresh: true,
  });
  if (current?.user.deletionRequestedAt) {
    throw new APIError("FORBIDDEN", { message: "account_deletion_pending" });
  }
  if (body.accept !== true) {
    return;
  }
  if (!current) {
    throw new APIError("FORBIDDEN", { message: SESSION_REQUIRED_CODE });
  }
  if (current.user.termsVersion !== TERMS_VERSION) {
    throw new APIError("FORBIDDEN", { message: TERMS_OUTDATED_CODE });
  }

  const oauthQuery = body.oauth_query;
  if (
    typeof oauthQuery !== "string" ||
    !(await verifyOAuthQueryParams(oauthQuery, ctx.context.secret))
  ) {
    throw new APIError("BAD_REQUEST", {
      message: AUTHORIZATION_EXPIRED_CODE,
      code: AUTHORIZATION_EXPIRED_CODE,
    });
  }
  const query = new URLSearchParams(oauthQuery);
  const clientId = query.get("client_id");
  if (!clientId || !findConnectedApp(clientId, env) || query.has("resource")) {
    throw oauthError("invalid_request", "unsupported authorization request");
  }

  const requested = query.get("scope")?.split(" ") ?? [];
  const accepted = typeof body.scope === "string" ? body.scope.split(" ") : [];
  const acceptable =
    accepted.every((scope) => isConnectedAppScope(scope) && requested.includes(scope)) &&
    accepted.includes(OFFLINE_ACCESS_SCOPE) &&
    ARCA_DATA_SCOPES.some((scope) => accepted.includes(scope));
  if (!acceptable || body.claims !== undefined) {
    throw oauthError("invalid_scope", "these scopes cannot be accepted");
  }

  const userId = current.user.id;
  if (typeof body.user_id !== "string") {
    throw oauthError("invalid_request", "user_id is required");
  }
  if (body.user_id !== userId) {
    throw new APIError("CONFLICT", { message: VIEWER_CHANGED_CODE, code: VIEWER_CHANGED_CODE });
  }
  const activeOrganizationId = current.session.activeOrganizationId;
  const householdId = await resolveHouseholdId(
    db,
    userId,
    current.session.id,
    typeof activeOrganizationId === "string" ? activeOrganizationId : null,
  );
  if (!householdId || typeof body.household_id !== "string") {
    throw oauthError("invalid_request", "household_id is required");
  }
  if (body.household_id !== householdId) {
    throw new APIError("CONFLICT", {
      message: HOUSEHOLD_CHANGED_CODE,
      code: HOUSEHOLD_CHANGED_CODE,
    });
  }

  await db
    .delete(oauthConsent)
    .where(and(eq(oauthConsent.clientId, clientId), eq(oauthConsent.userId, userId)));
}

export async function guardConnectedAppRequest(
  ctx: GenericEndpointContext,
  db: Database,
  env: AuthEnv,
): Promise<void> {
  const { path } = ctx;
  if (!path.startsWith("/oauth2/") && !path.startsWith("/admin/oauth2/")) {
    return;
  }
  if (!OPEN_PATHS.has(path)) {
    throw new APIError("NOT_FOUND");
  }
  if (path === AUTHORIZE_PATH) {
    if (!isConsentReentry(ctx)) {
      forceConsent(ctx);
    }
    return;
  }
  if (path === CONSENT_PATH) {
    await replaceConnectionOnAccept(ctx, db, env);
    return;
  }
  const body = bodySchema.parse(ctx.body);
  refuseUnsupportedCredentials(body);
  if (path === TOKEN_PATH) {
    if (body.resource !== undefined) {
      throw oauthError("invalid_target", "resource indicators are not supported");
    }
    // The plugin trims grant_type, so a padded one would reach a grant that
    // the check below did not recognise.
    if (!GRANT_TYPES.has(body.grant_type)) {
      throw oauthError("unsupported_grant_type", "unsupported grant_type");
    }
    await assertGrantStillConnected(db, body);
  }
}
