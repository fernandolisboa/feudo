import { createHash } from "node:crypto";

import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink, organization } from "better-auth/plugins";
import { and, count, eq, inArray, isNotNull, isNull, like, or } from "drizzle-orm";
import { DEFAULT_RESERVE_MULTIPLE, evaluateRegistrationMode } from "@feudo/core";

import { householdSettings } from "@/modules/households/schema";
import {
  invitation as invitationTable,
  member,
  organization as organizationTable,
  session as sessionTable,
  user as userTable,
  verification,
} from "./schema";

import type { Database } from "@/platform/db/client";
import { createRuntimeSettings, type RuntimeSettings } from "@/platform/runtime-settings";
import { scheduleBackgroundTask } from "./background-tasks";
import { clearActiveHouseholdOnSessions } from "./clear-active-household";
import { buildExistingSignUpEmail } from "./email/existing-sign-up-email";
import { buildInvitationEmail } from "./email/invitation-email";
import { buildMagicLinkEmail } from "./email/magic-link-email";
import { buildResetPasswordEmail } from "./email/reset-password-email";
import { buildVerificationEmail } from "./email/verification-email";
import { endAppConnectionsForUser } from "./connected-apps/connection";
import { guardConnectedAppRequest } from "./connected-apps/guards";
import { connectedAppsProvider } from "./connected-apps/provider";
import { getEmailSender } from "./email/select";
import type { SendEmailInput } from "./email/sender";
import { reserveEmailQuota } from "./email-quota";
import { readAuthBaseUrl, readAuthSecret } from "./env";
import { hasPendingInvitation, INVITATION_RATE_LIMITED_CODE } from "./invitations";
import { offerNewPasswordAfter } from "./magic-link-url";
import { hasPasswordSignIn } from "./password-sign-in";
import { resolveRegistrationMode } from "./registration-mode";
import { TERMS_NOT_ACCEPTED, TERMS_VERSION } from "./terms";
import { markTimingFloorRequestStart, waitForTimingFloor } from "./timing-floor";
import {
  describeExpiryPtBR,
  INVITATION_EXPIRES_IN_SECONDS,
  MAGIC_LINK_EXPIRES_IN_SECONDS,
  RESET_PASSWORD_EXPIRES_IN_SECONDS,
  VERIFICATION_EXPIRES_IN_SECONDS,
} from "./token-expiry";
import { confirmationPageUrl, nextFromCallbackUrl, readSignUpNext } from "./verification-link-url";

// A household is a small pool of people, not an org chart: 20 households per
// user is already generous headroom and keeps a compromised account from
// spraying orgs.
const ORGANIZATION_LIMIT = 20;
// Mirrors households/validation.ts's DEFAULT_TIME_ZONE. Duplicated as a
// literal, not imported: auth must never depend on households
// (docs/adr/0001), and this is the fallback the raw /organization/create
// endpoint gets if it is ever called outside households.createHousehold,
// which immediately overwrites it with the caller's chosen values. The
// reserve multiple's own default is a domain constant (packages/core), not a
// households-slice one, so it is imported directly rather than duplicated.
const FALLBACK_HOUSEHOLD_TIME_ZONE = "America/Sao_Paulo";
const FALLBACK_HOUSEHOLD_RESERVE_MULTIPLE = DEFAULT_RESERVE_MULTIPLE;
const OWNER_ROLE = "owner";
const MEMBER_ROLES: ReadonlySet<string> = new Set(["admin", "member"]);
// households/membership.ts stores and reads back a single role per member
// (beforeCreateInvitation below rejects a multi-role invitation outright),
// but a raw member row's role is still read here as Better Auth's own
// comma-joined string shape, defensively, rather than an exact-match against
// "member".
const INVITATION_READ_ROLES = new Set(["owner", "admin"]);
// Mirrors households/validation.ts's/auth/validation.ts's own 120-char
// bound at the edge (Zod) — this is the server-side floor for a raw call
// that skips the app's forms entirely.
const MAX_NAME_LENGTH = 120;
// A household is a small pool of people, not a mailing list (see
// the invitation quota in email-quota.ts, the per-inviter check): this is the
// plugin's own ceiling on pending invitations per household.
const INVITATION_LIMIT = 10;

function readTermsVersion(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const value = (body as Record<string, unknown>).termsVersion;
  return typeof value === "string" ? value : undefined;
}

function readName(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const value = (body as Record<string, unknown>).name;
  return typeof value === "string" ? value : undefined;
}

// Better Auth's own schema for a household name is only min(1); this is the
// same 120-char floor sign-up and /update-user get, for a raw
// /organization/create or /organization/update that skips the app's forms.
// Feudo never uses logo or metadata on organization (data minimization).
function assertOrganizationFields(organization: {
  name?: unknown;
  logo?: unknown;
  metadata?: unknown;
}): void {
  if (organization.logo || organization.metadata) {
    throw new APIError("BAD_REQUEST", { message: "logo_and_metadata_not_supported" });
  }
  if (typeof organization.name === "string" && organization.name.length > MAX_NAME_LENGTH) {
    throw new APIError("BAD_REQUEST", { message: "name_too_long" });
  }
}

const CONSENT_FIELDS = ["termsVersion", "termsAcceptedAt"] as const;

function hasConsentField(body: unknown): boolean {
  if (typeof body !== "object" || body === null) {
    return false;
  }
  const keys = Object.keys(body);
  return CONSENT_FIELDS.some((field) => keys.includes(field));
}

function readQueryStringField(query: unknown, field: string): string | undefined {
  if (typeof query !== "object" || query === null) {
    return undefined;
  }
  const value = (query as Record<string, unknown>)[field];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

// Mirrors listInvitations' own fallback (crud-invites.mjs: `ctx.query?.organizationId ||
// session.session.activeOrganizationId`) and getFullOrganization's
// (crud-org.mjs: `ctx.query?.organizationSlug || ctx.query?.organizationId ||
// session.session.activeOrganizationId`): `||`, not `??`, so an empty-string
// query value falls through to the active organization instead of the guard
// below silently skipping its check on a falsy-but-defined id.
function readQueryOrganizationId(query: unknown): string | undefined {
  return readQueryStringField(query, "organizationId");
}

function readQueryOrganizationSlug(query: unknown): string | undefined {
  return readQueryStringField(query, "organizationSlug");
}

function readEmail(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const value = (body as Record<string, unknown>).email;
  return typeof value === "string" ? value : undefined;
}

// A user whose account deletion is pending can still sign in, but only to
// cancel it (privacy slice, ADR-0008): getCurrentSession already refuses
// them, and these raw endpoints must not let them act on households or
// change their identity behind its back.
function isBlockedWhileDeletionPending(path: string): boolean {
  return path.startsWith("/organization/") || path === "/update-user" || path === "/change-email";
}

function logSendFailure(label: string, error: unknown): void {
  console.error(`${label} email send failed`, error instanceof Error ? error.name : "UnknownError");
}

// activeOrganizationId lives on the session row (organization plugin
// extension) but isn't part of Better Auth's own base Session type — pass
// this as getSessionFromCtx's session generic so reading it doesn't fall
// through to the default Record<string, any>'s implicit `any`.
type SessionActiveOrganization = { activeOrganizationId?: string | null };

function hasInvitationReadRole(role: string | null | undefined): boolean {
  if (!role) {
    return false;
  }
  return role.split(",").some((entry) => INVITATION_READ_ROLES.has(entry.trim()));
}

const RESET_PASSWORD_VERIFICATION_PREFIX = "reset-password:";
const HASHED_RESET_PASSWORD_PREFIX = "reset-password-sha256:";

// ADR-0008: a reset token never sits in the database in clear, or a read of
// the verification table becomes an account takeover. Better Auth hashes the
// incoming "reset-password:<token>" this way on lookup and, on a miss, retries
// it unhashed so rows written before this option still work until they expire.
// The stored prefix must therefore be one no "reset-password:<token>" can
// spell: under "reset-password:<digest>", submitting the digest itself as the
// token would match the row through that unhashed retry.
function hashResetPasswordIdentifier(identifier: string): Promise<string> {
  const digest = createHash("sha256").update(identifier).digest("base64url");
  return Promise.resolve(`${HASHED_RESET_PASSWORD_PREFIX}${digest}`);
}

// Confirming through the mailbox may hand a sign-up filled in by someone else
// to its owner, so the acceptance recorded with it is not theirs.
async function clearUnprovenTermsAcceptance(db: Database, userId: string): Promise<void> {
  await db
    .update(userTable)
    .set({ termsVersion: TERMS_NOT_ACCEPTED })
    .where(and(eq(userTable.id, userId), eq(userTable.emailVerified, false)));
}

async function confirmEmailAddress(db: Database, userId: string): Promise<void> {
  await db
    .update(userTable)
    .set({ emailVerified: true })
    .where(and(eq(userTable.id, userId), eq(userTable.emailVerified, false)));
}

async function deleteOtherPasswordResetTokens(db: Database, userId: string): Promise<void> {
  await db
    .delete(verification)
    .where(
      and(
        eq(verification.value, userId),
        or(
          like(verification.identifier, `${HASHED_RESET_PASSWORD_PREFIX}%`),
          like(verification.identifier, `${RESET_PASSWORD_VERIFICATION_PREFIX}%`),
        ),
      ),
    );
}

export function buildAuthOptions(
  db: Database,
  env: NodeJS.ProcessEnv = process.env,
  runtimeSettings: RuntimeSettings = createRuntimeSettings(env),
) {
  const baseURL = readAuthBaseUrl(env);
  // Built eagerly, not inside sendVerificationEmail below: Better Auth swallows
  // that callback's rejection into a logged "background task" failure and still
  // reports the request ok (docs/runbooks/auth.md), so a misconfigured provider
  // must throw here, while buildAuthOptions runs, to actually fail the request.
  const emailSender = getEmailSender(env);

  function scheduleAuthEmail(label: string, userId: string, message: SendEmailInput): void {
    const sendPromise = reserveEmailQuota(db, userId, "auth")
      .then((reserved) => (reserved ? emailSender.send(message) : null))
      .catch((error: unknown) => {
        logSendFailure(label, error);
      });
    scheduleBackgroundTask(sendPromise);
  }

  // Shared by /organization/list-invitations and /organization/get-full-organization
  // (both hooks.before branches below): each resolves its own organizationId
  // (query, slug, or the session's active household) first, then this only
  // checks the caller's own membership role there. Unauthenticated or
  // unresolved-organization requests are left to the underlying endpoint's
  // own error (401 or "Organization ID is required"/null).
  async function requireInvitationReadRole(
    ctx: Parameters<typeof getSessionFromCtx>[0],
    organizationId: string | undefined,
  ): Promise<void> {
    if (!organizationId) {
      return;
    }
    const rawSession = await getSessionFromCtx(ctx);
    if (!rawSession) {
      return;
    }
    const [callerMembership] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, organizationId), eq(member.userId, rawSession.user.id)));
    if (!hasInvitationReadRole(callerMembership?.role)) {
      throw new APIError("FORBIDDEN", { message: "owner_or_admin_required" });
    }
  }

  // ADR-0001 (2026-10-03): a household pending deletion is hidden from every
  // member, so no raw /organization/* endpoint may read or change it either,
  // or a restore would not bring it back as it was. Each endpoint names its
  // household by organizationId or organizationSlug, in the body or the
  // query, or falls back to the session's active household.
  async function assertTargetHouseholdNotPendingDeletion(
    ctx: Parameters<typeof getSessionFromCtx>[0],
  ): Promise<void> {
    const rawSession = await getSessionFromCtx<Record<string, unknown>, SessionActiveOrganization>(
      ctx,
    );
    const ids = [
      readQueryStringField(ctx.body, "organizationId"),
      readQueryOrganizationId(ctx.query),
      rawSession?.session.activeOrganizationId ?? undefined,
    ].filter((id) => id !== undefined);
    const slugs = [
      readQueryStringField(ctx.body, "organizationSlug"),
      readQueryOrganizationSlug(ctx.query),
    ].filter((slug) => slug !== undefined);
    if (ids.length === 0 && slugs.length === 0) {
      return;
    }
    const [pending] = await db
      .select({ id: organizationTable.id })
      .from(organizationTable)
      .where(
        and(
          or(
            ids.length > 0 ? inArray(organizationTable.id, ids) : undefined,
            slugs.length > 0 ? inArray(organizationTable.slug, slugs) : undefined,
          ),
          isNotNull(organizationTable.deletionRequestedAt),
        ),
      )
      .limit(1);
    if (pending) {
      throw new APIError("FORBIDDEN", { message: "household_deletion_pending" });
    }
  }

  async function assertCurrentTermsAccepted(
    ctx: Parameters<typeof getSessionFromCtx>[0],
  ): Promise<void> {
    const rawSession = await getSessionFromCtx(ctx);
    if (rawSession && rawSession.user.termsVersion !== TERMS_VERSION) {
      throw new APIError("FORBIDDEN", { message: "terms_outdated" });
    }
  }

  async function assertInviterUnderHourlyLimit(
    ctx: Parameters<typeof getSessionFromCtx>[0],
  ): Promise<void> {
    const rawSession = await getSessionFromCtx(ctx);
    if (!rawSession) {
      return;
    }
    if (!(await reserveEmailQuota(db, rawSession.user.id, "invitation"))) {
      throw new APIError("TOO_MANY_REQUESTS", {
        message: "invitation_rate_limited",
        code: INVITATION_RATE_LIMITED_CODE,
      });
    }
  }

  // Mirrors households.createHousehold's already_has_household: a user
  // starts a household only while they have none (a household pending
  // deletion counts as gone, as in getCurrentSession). Joining more happens
  // only by invitation.
  async function assertHasNoHousehold(userId: string): Promise<void> {
    const [existing] = await db
      .select({ id: member.id })
      .from(member)
      .innerJoin(organizationTable, eq(organizationTable.id, member.organizationId))
      .where(and(eq(member.userId, userId), isNull(organizationTable.deletionRequestedAt)))
      .limit(1);
    if (existing) {
      throw new APIError("FORBIDDEN", { message: "already_has_household" });
    }
  }

  async function assertHouseholdNotPendingDeletion(organizationId: string): Promise<void> {
    const [pending] = await db
      .select({ id: organizationTable.id })
      .from(organizationTable)
      .where(
        and(
          eq(organizationTable.id, organizationId),
          isNotNull(organizationTable.deletionRequestedAt),
        ),
      )
      .limit(1);
    if (pending) {
      throw new APIError("FORBIDDEN", { message: "household_deletion_pending" });
    }
  }

  return {
    database: drizzleAdapter(db, { provider: "pg" }),
    secret: readAuthSecret(env),
    baseURL,
    trustedOrigins: [baseURL],
    // The OAuth provider answers discovery before any hook runs (ADR-0016).
    disabledPaths: [
      "/.well-known/oauth-authorization-server",
      "/.well-known/oauth-authorization-server/api/auth",
      "/.well-known/openid-configuration",
    ],
    verification: {
      storeIdentifier: {
        default: "plain",
        overrides: {
          [RESET_PASSWORD_VERIFICATION_PREFIX]: { hash: hashResetPasswordIdentifier },
        },
      },
    },
    databaseHooks: {
      user: {
        update: {
          // A magic link confirms an unconfirmed sign-up through this write
          // (revokeUnprovenAccountAccess); see clearUnprovenTermsAcceptance.
          before: (data, context) =>
            Promise.resolve(
              context?.path === "/magic-link/verify" && data.emailVerified === true
                ? { data: { termsVersion: TERMS_NOT_ACCEPTED } }
                : undefined,
            ),
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_PASSWORD_EXPIRES_IN_SECONDS,
      // Better Auth calls this through runInBackgroundOrAwait, which would
      // await it inline unless advanced.backgroundTasks.handler is set
      // instance-wide — but that option also covers sendVerificationEmail
      // (sign-up, resend, unverified sign-in), which isn't behind the
      // timing floor and has nothing to gain from racing its own response.
      // Scheduling the send ourselves, scoped to just this callback, is what
      // lets runInBackgroundOrAwait's own `await` resolve immediately
      // instead: our callback returns as soon as it hands the send off,
      // without ever awaiting the provider call itself.
      sendResetPassword: ({ user, url }) => {
        // buildResetPasswordEmail runs before the send is scheduled, so a
        // throw here (e.g. a malformed url) must not escape as a synchronous
        // exception: that would short-circuit runInBackgroundOrAwait with a
        // fast 500 before the `after` hook's waitForTimingFloor ever runs,
        // reopening the timing side-channel this ticket closes.
        try {
          const email = buildResetPasswordEmail(
            url,
            describeExpiryPtBR(RESET_PASSWORD_EXPIRES_IN_SECONDS),
          );
          scheduleAuthEmail("reset-password", user.id, { to: user.email, ...email });
        } catch (error) {
          logSendFailure("reset-password", error);
        }
        return Promise.resolve();
      },
      // Scheduled like sendResetPassword, so the answer never waits on the provider.
      onExistingUserSignUp: async ({ user }, request) => {
        try {
          const next = await readSignUpNext(request);
          const email = buildExistingSignUpEmail(baseURL, user.emailVerified, next);
          scheduleAuthEmail("existing-sign-up", user.id, { to: user.email, ...email });
        } catch (error) {
          logSendFailure("existing-sign-up", error);
        }
      },
      // The token just consumed to reach this callback is already gone
      // (consumeVerificationValue deletes it); any other outstanding
      // reset-password token for the same user is still live and would
      // otherwise let a stale link set yet another password later.
      // Whoever had the old password may have connected an app. The plugin
      // calls this after the password is already changed, so a throw here
      // reports the reset as failed and the next one tries again (ADR-0016).
      onPasswordReset: async ({ user }) => {
        // First, so a failure below never leaves the new password on an
        // acceptance its holder did not give.
        await clearUnprovenTermsAcceptance(db, user.id);
        await endAppConnectionsForUser(db, user.id);
        await deleteOtherPasswordResetTokens(db, user.id);
        // The link proved the mailbox and its password replaced any set before
        // that proof. Last, so nothing above is left undone on a confirmed user.
        await confirmEmailAddress(db, user.id);
      },
    },
    user: {
      additionalFields: {
        termsVersion: {
          type: "string",
          required: true,
          input: true,
        },
        termsAcceptedAt: {
          type: "date",
          required: true,
          input: false,
          defaultValue: () => new Date(),
        },
        theme: {
          type: "string",
          required: false,
          input: false,
          // Literal, not modules/theme's DEFAULT_THEME: auth must not
          // import theme at runtime (modules/theme owns theme validity).
          defaultValue: "caderno",
        },
        layout: {
          type: "string",
          required: false,
          input: false,
          defaultValue: "sidebar",
        },
        deletionRequestedAt: {
          type: "date",
          required: false,
          input: false,
        },
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      expiresIn: VERIFICATION_EXPIRES_IN_SECONDS,
      sendVerificationEmail: ({ user, url, token }) => {
        try {
          const next = nextFromCallbackUrl(new URL(url).searchParams.get("callbackURL"));
          const email = buildVerificationEmail(
            confirmationPageUrl(baseURL, token, next),
            describeExpiryPtBR(VERIFICATION_EXPIRES_IN_SECONDS),
          );
          scheduleAuthEmail("verification", user.id, { to: user.email, ...email });
        } catch (error) {
          logSendFailure("verification", error);
        }
        return Promise.resolve();
      },
    },
    // Vercel sets x-real-ip to the client address and overwrites
    // x-forwarded-for with it, so neither can be spoofed there; naming both
    // keeps the limiter keyed per client instead of falling back to one
    // shared bucket (where one client could lock everyone out) if a hop ever
    // forwards a multi-value x-forwarded-for.
    advanced: {
      ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      // A custom rule replaces the plugin's own rather than tightening it,
      // so magic-link requests are pinned to the plugin's 60s/5. The
      // reset-password submission isn't covered by any built-in special
      // rule, so it gets the sign-in family's 10s/3.
      // `/magic-link/verify` and `/reset-password/*` are the GET links an
      // email client re-opens (link previews, double-clicks) and their tokens
      // are single-use anyway, so they get a looser ceiling: a 429 on a GET a
      // real user's browser navigates to would surface as raw JSON instead of
      // the app's error page (no route handler intercepts it). None of these
      // is per recipient; reserveEmailQuota is.
      customRules: {
        "/sign-in/magic-link": { window: 60, max: 5 },
        "/magic-link/verify": { window: 10, max: 20 },
        "/reset-password": { window: 10, max: 3 },
        "/reset-password/*": { window: 10, max: 20 },
        // auth.api.createInvitation (households.inviteMember) never
        // traverses this limiter — only a direct HTTP call to the raw
        // endpoint does — so this is a second, independent ceiling next to
        // the per-inviter database count in hooks.before, not a replacement
        // for it.
        "/organization/invite-member": { window: 60, max: 5 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        markTimingFloorRequestStart(ctx.path, ctx.context);
        // Ahead of every other check: its session read must be the first one.
        await guardConnectedAppRequest(ctx, db, env);

        // Opening a link confirms nothing: confirming an email takes the
        // sign-up's own password, on our page. Only server-side calls, which
        // carry no request, reach the endpoint.
        if (ctx.path === "/verify-email" && ctx.request) {
          throw ctx.redirect(
            confirmationPageUrl(
              baseURL,
              readQueryStringField(ctx.query, "token") ?? "",
              nextFromCallbackUrl(readQueryStringField(ctx.query, "callbackURL")),
            ),
          );
        }

        if (isBlockedWhileDeletionPending(ctx.path)) {
          const rawSession = await getSessionFromCtx(ctx);
          if (rawSession?.user.deletionRequestedAt) {
            throw new APIError("FORBIDDEN", { message: "account_deletion_pending" });
          }
        }

        if (ctx.path.startsWith("/organization/")) {
          await assertTargetHouseholdNotPendingDeletion(ctx);
          // Pages send a user with outdated terms to the acceptance page
          // (redirectIfTermsOutdated); a raw HTTP call never renders a page,
          // so it is refused here instead. Server-side auth.api calls carry
          // no request and stay with the pages' own gate.
          if (ctx.request) {
            await assertCurrentTermsAccepted(ctx);
          }
        }

        // Counts every call, resend included: Better Auth's resend path sends
        // again on the existing row and never reaches beforeCreateInvitation.
        // Covers households' inviteMember and resendInvitation (auth.api, no
        // IP limiter) and a raw HTTP call alike.
        if (ctx.path === "/organization/invite-member") {
          await assertInviterUnderHourlyLimit(ctx);
          return;
        }

        // Both raw endpoints below return invitation data (pending invitee
        // emails) to any *member* of the organization, not just the people
        // who can manage invites (Better Auth 1.7.3's crud-invites.mjs and
        // adapter.mjs's findFullOrganization join in `invitation: true`). No
        // organizationHooks entry point exists for either, so this is
        // enforced the same way /update-user and /sign-up/email are below: a
        // path-matched branch in the global before hook. listMembers
        // (households.ts) and /organization/list-members stay open to every
        // member on purpose — only invitee emails are restricted here.
        if (ctx.path === "/organization/list-invitations") {
          const rawSession = await getSessionFromCtx<
            Record<string, unknown>,
            SessionActiveOrganization
          >(ctx);
          const organizationId =
            readQueryOrganizationId(ctx.query) ||
            rawSession?.session.activeOrganizationId ||
            undefined;
          await requireInvitationReadRole(ctx, organizationId);
          return;
        }

        if (ctx.path === "/organization/get-full-organization") {
          const rawSession = await getSessionFromCtx<
            Record<string, unknown>,
            SessionActiveOrganization
          >(ctx);
          const organizationSlug = readQueryOrganizationSlug(ctx.query);
          let organizationId =
            readQueryOrganizationId(ctx.query) ||
            rawSession?.session.activeOrganizationId ||
            undefined;
          if (organizationSlug) {
            const [bySlug] = await db
              .select({ id: organizationTable.id })
              .from(organizationTable)
              .where(eq(organizationTable.slug, organizationSlug))
              .limit(1);
            organizationId = bySlug?.id;
          }
          await requireInvitationReadRole(ctx, organizationId);
          return;
        }

        if (ctx.path === "/update-user") {
          // Consent fields are input:true/write-once at sign-up (docs/adr/0008); a
          // signed-in session must never be able to rewrite its own consent record.
          if (hasConsentField(ctx.body)) {
            throw new APIError("BAD_REQUEST", { message: "consent_fields_immutable" });
          }
          const updatedName = readName(ctx.body);
          if (updatedName !== undefined && updatedName.length > MAX_NAME_LENGTH) {
            throw new APIError("BAD_REQUEST", { message: "name_too_long" });
          }
          return;
        }

        if (ctx.path !== "/sign-up/email") {
          return;
        }

        const mode = await resolveRegistrationMode(runtimeSettings, env);
        const email = readEmail(ctx.body);
        const hasPendingInvite =
          mode === "invite" && email !== undefined ? await hasPendingInvitation(db, email) : false;

        const registrationDecision = evaluateRegistrationMode(mode, hasPendingInvite);
        if (!registrationDecision.allowed) {
          throw new APIError("FORBIDDEN", { message: registrationDecision.reason });
        }

        const name = readName(ctx.body);
        if (name !== undefined && name.length > MAX_NAME_LENGTH) {
          throw new APIError("BAD_REQUEST", { message: "name_too_long" });
        }

        if (readTermsVersion(ctx.body) !== TERMS_VERSION) {
          throw new APIError("BAD_REQUEST", { message: "terms_not_accepted" });
        }

        // termsAcceptedAt is input:false, but Better Auth's sign-up body schema
        // passes unknown keys through unchanged, so a client-sent value still
        // reaches parseInputData and either overrides the field's defaultValue
        // function with itself (unset) or throws (update). Stripping it here is
        // what actually forces the server-clock defaultValue to run.
        if (ctx.body && typeof ctx.body === "object") {
          delete (ctx.body as Record<string, unknown>).termsAcceptedAt;
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        await waitForTimingFloor(ctx.path, ctx.context);
      }),
    },
    plugins: [
      organization({
        // 24h, overriding the plugin's 48h default (ADR-0001). Owner is the
        // default creatorRole and owner/admin/member are the plugin's default
        // roles, so no ac/roles override is needed to match household vocabulary.
        invitationExpiresIn: INVITATION_EXPIRES_IN_SECONDS,
        organizationLimit: ORGANIZATION_LIMIT,
        invitationLimit: INVITATION_LIMIT,
        requireEmailVerificationOnInvitation: true,
        sendInvitationEmail: async ({ id, email, role, organization, inviter }) => {
          const invitationEmail = buildInvitationEmail({
            url: `${baseURL}/convite/${id}`,
            householdName: organization.name,
            inviterName: inviter.user.name,
            role,
            expiresIn: describeExpiryPtBR(INVITATION_EXPIRES_IN_SECONDS),
          });
          // The invitation row is already committed by the time this runs
          // (createInvitation's route creates it, then calls this) and
          // Better Auth's runInBackgroundOrAwait only logs a rejection here
          // without failing the request — a provider failure must be
          // recorded on the row itself, or /configuracoes' pending-invitations table
          // would show a normal-looking invite the recipient never got.
          try {
            await emailSender.send({ to: email, ...invitationEmail });
            await db
              .update(invitationTable)
              .set({ deliveryFailedAt: null, lastSentAt: new Date() })
              .where(eq(invitationTable.id, id));
          } catch (error) {
            logSendFailure("invitation", error);
            await db
              .update(invitationTable)
              .set({ deliveryFailedAt: new Date(), lastSentAt: new Date() })
              .where(eq(invitationTable.id, id));
          }
        },
        organizationHooks: {
          beforeCreateOrganization: async ({ organization, user }) => {
            assertOrganizationFields(organization);
            await assertHasNoHousehold(user.id);
          },
          beforeUpdateOrganization: ({ organization }) => {
            assertOrganizationFields(organization);
            return Promise.resolve();
          },
          // Safety net for any organization created outside
          // households.createHousehold (e.g. a direct call to the raw
          // endpoint): guarantees every household has a settings row, so no
          // caller can observe a household with none. createHousehold
          // immediately overwrites this default with the caller's input.
          afterCreateOrganization: async ({ organization }) => {
            await db
              .insert(householdSettings)
              .values({
                householdId: organization.id,
                timeZone: FALLBACK_HOUSEHOLD_TIME_ZONE,
                reserveMultiple: FALLBACK_HOUSEHOLD_RESERVE_MULTIPLE,
              })
              .onConflictDoNothing();
          },
          // Owner never transfers through this generic endpoint (ADR-0001):
          // ownership only moves through households.transferOwnership, a
          // dedicated action that promotes and demotes in one database
          // transaction, bypassing this hook entirely. The partial unique
          // index on member (organization_id) where role = 'owner' is the
          // second, DB-level line of defense. Better Auth hands newRole over
          // comma-joined ("member,owner") and its own permission checks split
          // on the comma, while that index and the owner trigger compare
          // role = 'owner' exactly: a multi-role value would make the two
          // layers disagree on who owns the household, so only one plain
          // admin or member role passes.
          beforeUpdateMemberRole: ({ newRole }) => {
            // Typed as a string; widened on purpose, as in
            // beforeCreateInvitation below, so an array never slips through.
            const role = newRole as string | string[];
            if (Array.isArray(role) || role.includes(",")) {
              throw new APIError("BAD_REQUEST", { message: "multiple_roles_not_allowed" });
            }
            if (role === OWNER_ROLE) {
              throw new APIError("FORBIDDEN", { message: "owner_role_not_transferable" });
            }
            if (!MEMBER_ROLES.has(role)) {
              throw new APIError("BAD_REQUEST", { message: "role_not_allowed" });
            }
            return Promise.resolve();
          },
          // Mirrors beforeUpdateMemberRole: nobody is ever invited as owner
          // (ADR-0001) — a household always has exactly one, established at
          // creation and moved only through households.transferOwnership.
          // households/membership.ts stores and reads back a single role per
          // member, so a multi-role invitation (an array, or a comma-joined
          // string once Better Auth's own parseRoles has run) is rejected
          // outright rather than silently keeping only the first role.
          beforeCreateInvitation: async ({ invitation }) => {
            // Typed as a plain string, but Better Auth's own parseRoles
            // already comma-joins an array body before this hook runs, and
            // nothing stops a raw caller from sending one directly — the
            // array check is defensive against either.
            const role = invitation.role as string | string[];
            if (Array.isArray(role) || role.includes(",")) {
              throw new APIError("BAD_REQUEST", { message: "multiple_roles_not_allowed" });
            }
            if (role === OWNER_ROLE) {
              throw new APIError("FORBIDDEN", { message: "owner_role_not_invitable" });
            }
            await assertHouseholdNotPendingDeletion(invitation.organizationId);
          },
          // A household whose deletion is pending is hidden from its own
          // members (ADR-0008); nobody new joins it in the meantime.
          beforeAcceptInvitation: async ({ organization }) => {
            await assertHouseholdNotPendingDeletion(organization.id);
          },
          // households.cancelInvitation reports the truth for an invitation
          // that already moved past "pending" (accepted or rejected) instead
          // of silently overwriting its status to "canceled" and reporting
          // success for an action that changed nothing meaningful.
          beforeCancelInvitation: ({ invitation }) => {
            if (invitation.status !== "pending") {
              throw new APIError("BAD_REQUEST", { message: "invitation_not_pending" });
            }
            return Promise.resolve();
          },
          // A raw call to /organization/delete must never erase a household
          // that still has other members in it.
          beforeDeleteOrganization: async ({ organization }) => {
            const [row] = await db
              .select({ total: count() })
              .from(member)
              .where(eq(member.organizationId, organization.id));
            if ((row?.total ?? 0) > 1) {
              throw new APIError("BAD_REQUEST", { message: "household_has_other_members" });
            }
          },
          // A removed member's existing sessions must stop scoping data to
          // the household they were removed from, immediately, not just on
          // their next getCurrentSession() re-validation.
          afterRemoveMember: async ({ user, organization }) => {
            await clearActiveHouseholdOnSessions(db, user.id, organization.id);
          },
          afterDeleteOrganization: async ({ organization }) => {
            await db
              .update(sessionTable)
              .set({ activeOrganizationId: null })
              .where(eq(sessionTable.activeOrganizationId, organization.id));
          },
        },
      }),
      magicLink({
        // Sign-up policy (registration mode, terms acceptance) is enforced
        // only on /sign-up/email's hooks.before; letting magic link mint new
        // accounts would bypass both. It only ever signs in an existing user.
        disableSignUp: true,
        storeToken: "hashed",
        expiresIn: MAGIC_LINK_EXPIRES_IN_SECONDS,
        sendMagicLink: async ({ email, url }, ctx) => {
          // Better Auth always mints and stores the token before calling
          // this, regardless of whether the email exists; only the send
          // itself is gated here, so requesting a link for a stranger's
          // address never turns Feudo into an unauthenticated mailer for
          // that inbox (quota, deliverability reputation).
          const existing = await ctx?.context.internalAdapter.findUserByEmail(email);
          if (!existing) {
            return;
          }
          // buildMagicLinkEmail runs before the send is scheduled; a throw
          // here must stay inside this async function's own rejection path
          // (it already is, since sendMagicLink is async) rather than ever
          // becoming a synchronous exception, so it cannot short-circuit the
          // known branch ahead of the unknown one's fast return above.
          try {
            // Signing in by link proves the mailbox, so Better Auth drops a
            // password set before that proof.
            const removesPassword =
              !existing.user.emailVerified && (await hasPasswordSignIn(db, existing.user.id));
            const magicLinkEmail = buildMagicLinkEmail(
              removesPassword ? offerNewPasswordAfter(url) : url,
              describeExpiryPtBR(MAGIC_LINK_EXPIRES_IN_SECONDS),
              removesPassword,
            );
            // This plugin awaits sendMagicLink directly (it never routes
            // through runInBackgroundOrAwait), so awaiting the send here would
            // block a known address's response on the provider — exactly the
            // gap this ticket closes. Scheduling it instead keeps the known
            // and unknown branches equally fast; the .catch keeps the failure
            // logged instead of becoming an unhandled rejection, since
            // scheduleBackgroundTask does not log for us. The per-recipient
            // quota is checked inside the same task, so a refused send
            // answers exactly like a sent one.
            const sendPromise = reserveEmailQuota(db, existing.user.id, "auth")
              .then((reserved) =>
                reserved ? emailSender.send({ to: email, ...magicLinkEmail }) : null,
              )
              .catch((error: unknown) => {
                logSendFailure("magic-link", error);
              });
            scheduleBackgroundTask(sendPromise);
          } catch (error) {
            // A provider failure for a known address must not surface as a
            // fast, non-`APIError` 500 — that would skip the timing-floor
            // after-hook and let a caller tell known and unknown addresses
            // apart by status code alone.
            logSendFailure("magic-link", error);
          }
        },
      }),
      connectedAppsProvider(db, env),
      nextCookies(),
    ],
  } satisfies BetterAuthOptions;
}
