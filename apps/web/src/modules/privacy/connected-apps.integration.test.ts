import { beforeEach, describe, expect, it } from "vitest";

import { resolveAppAccess, type CurrentSession } from "@/modules/auth";
import { oauthAccessToken, oauthConsent, oauthRefreshToken } from "@/modules/auth/schema";
import {
  AUTH_ORIGIN,
  connectApp,
  createHousehold,
  issueCode,
  exchangeCode,
  refresh,
  userIdOf,
} from "@/modules/auth/test/connect-app";
import { fakeEmailSender } from "@/modules/auth/test";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import { withTestDb } from "@/platform/db/test/harness";

import { cancelAccountDeletion, requestAccountDeletion } from "./service";

import type { Database } from "@/platform/db/client";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

async function signedIn(db: Database): Promise<{ headers: Headers; session: CurrentSession }> {
  const headers = await signUpVerifiedUser(db, {
    name: "Ana",
    email: "ana@example.com",
    password: "correct-horse",
  });
  const householdId = await createHousehold(headers, "Casa");
  return {
    headers,
    session: {
      userId: await userIdOf(headers),
      name: "Ana",
      email: "ana@example.com",
      householdId,
      theme: "caderno",
      layout: "sidebar",
      termsVersion: "",
    },
  };
}

describe("account deletion and connected apps (integration)", () => {
  it("ends the connection and its tokens at the request, and a cancel does not revive it", async () => {
    await withTestDb(async (db) => {
      const { headers, session } = await signedIn(db);
      const tokens = await connectApp(headers);
      const pending = await issueCode(headers);
      const reconnected = await connectApp(headers);

      const outcome = await requestAccountDeletion(session, db, {
        emailSender: fakeEmailSender,
        now: new Date(),
        cancelUrl: `${AUTH_ORIGIN}/exclusao-agendada`,
      });
      expect(outcome.status).toBe("ok");
      await cancelAccountDeletion({ ...session, deletionRequestedAt: new Date() }, db);

      expect(await db.select().from(oauthConsent)).toHaveLength(0);
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
      expect(await db.select().from(oauthRefreshToken)).toHaveLength(0);
      expect(await resolveAppAccess(db, reconnected.access_token, new Date())).toBeNull();
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
      expect((await exchangeCode(pending.code, pending.pkce.verifier)).status).toBe(400);
    });
  });

  it("ends a connection that slipped in during the grace when the deletion is cancelled", async () => {
    await withTestDb(async (db) => {
      const { headers, session } = await signedIn(db);
      const tokens = await connectApp(headers);
      const slipped = await db.select().from(oauthConsent);
      await requestAccountDeletion(session, db, {
        emailSender: fakeEmailSender,
        now: new Date(),
        cancelUrl: `${AUTH_ORIGIN}/exclusao-agendada`,
      });
      await db.insert(oauthConsent).values(slipped);

      const outcome = await cancelAccountDeletion(
        { ...session, deletionRequestedAt: new Date() },
        db,
      );

      expect(outcome.status).toBe("ok");
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
    });
  });

  it("keeps the connection when there was no deletion to cancel", async () => {
    await withTestDb(async (db) => {
      const { headers, session } = await signedIn(db);
      await connectApp(headers);

      const outcome = await cancelAccountDeletion(
        { ...session, deletionRequestedAt: new Date() },
        db,
      );

      expect(outcome.status).toBe("not_pending");
      expect(await db.select().from(oauthConsent)).toHaveLength(1);
    });
  });
});
