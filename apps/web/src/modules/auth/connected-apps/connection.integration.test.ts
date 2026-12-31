import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withTestDb } from "@/platform/db/test/harness";

import {
  fakeSentEmails,
  member as memberTable,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  organization,
  rateLimit,
  user,
} from "../schema";
import {
  activeHouseholdOf,
  AUTH_ORIGIN,
  connectApp,
  createHousehold,
  joinHousehold,
  readTokens,
  refresh,
  userIdOf,
} from "../test/connect-app";
import { extractTokenFromEmail } from "../test/extract-token-from-email";
import { signUpVerifiedUser } from "../test/sign-up-verified-user";
import { waitForLastFakeSentEmail } from "../test/wait-for-last-fake-sent-email";
import { requestPasswordReset, resetPassword } from "../service";
import { t } from "../strings";
import { getAuth } from "../auth";
import {
  endAppConnectionsForUser,
  getAppConnection,
  listAppConnectionsForExport,
  pruneAppConnections,
  resolveAppAccess,
} from "./connection";

import type { Database } from "@/platform/db/client";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

const DAY_MS = 24 * 60 * 60 * 1000;

async function resetPasswordOf(db: Database, email: string) {
  await db.delete(rateLimit);
  await db.delete(fakeSentEmails);
  await requestPasswordReset(email, new Headers());
  const sent = await waitForLastFakeSentEmail(db, email, {
    subject: t.resetPasswordEmail.subject,
  });
  return resetPassword(
    { token: extractTokenFromEmail(sent.text), newPassword: "another-horse" },
    new Headers(),
  );
}

async function person(db: Database, name: string) {
  // Sign-up has its own limit, shared by every caller with no address.
  await db.delete(rateLimit);
  const headers = await signUpVerifiedUser(db, {
    name,
    email: `${name.toLowerCase()}@example.com`,
    password: "correct-horse",
  });
  const householdId = await createHousehold(headers, `Casa ${name}`);
  return { headers, householdId, userId: await userIdOf(headers) };
}

describe("an app connection (integration)", () => {
  it("never reads another user or household, and writes to neither", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      const anaTokens = await connectApp(ana.headers);
      const biaTokens = await connectApp(bia.headers, "arca.income offline_access");

      const access = await resolveAppAccess(db, anaTokens.access_token, new Date());
      expect(access?.session.userId).toBe(ana.userId);
      expect(access?.session.householdId).toBe(ana.householdId);
      expect((await getAppConnection(db, { userId: ana.userId }))?.householdName).toBe("Casa Ana");

      await endAppConnectionsForUser(db, ana.userId);

      expect(await resolveAppAccess(db, anaTokens.access_token, new Date())).toBeNull();
      expect(
        (await resolveAppAccess(db, biaTokens.access_token, new Date()))?.session.householdId,
      ).toBe(bia.householdId);
      expect(await getAppConnection(db, { userId: ana.userId })).toBeNull();
      expect(await getAppConnection(db, { userId: bia.userId })).not.toBeNull();
    });
  });

  it("ends with a completed password reset, refresh and access tokens alike", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      const tokens = await connectApp(ana.headers);
      const biaTokens = await connectApp(bia.headers);

      expect(await resetPasswordOf(db, "ana@example.com")).toMatchObject({ status: "ok" });

      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
      expect(await resolveAppAccess(db, biaTokens.access_token, new Date())).not.toBeNull();
    });
  });

  it("reports a reset as failed when the connection could not be ended, and a new one retries", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      await connectApp(ana.headers);
      await db.execute(
        sql`create function refuse_disconnect() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`,
      );
      await db.execute(
        sql`create trigger refuse_disconnect before delete on oauth_consent for each row execute function refuse_disconnect()`,
      );
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

      try {
        expect(await resetPasswordOf(db, "ana@example.com")).toEqual({ status: "failed" });
      } finally {
        quiet.mockRestore();
        await db.execute(sql`drop function refuse_disconnect cascade`);
      }
      expect(await db.select().from(oauthConsent)).toHaveLength(1);

      expect(await resetPasswordOf(db, "ana@example.com")).toMatchObject({ status: "ok" });
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
    });
  });

  it("cannot hold a consent or a token for a household the user is not in", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      await connectApp(ana.headers);

      await expect(db.update(oauthConsent).set({ referenceId: bia.householdId })).rejects.toThrow();
      await expect(
        db.update(oauthAccessToken).set({ referenceId: bia.householdId }),
      ).rejects.toThrow();
      await expect(db.update(oauthRefreshToken).set({ userId: bia.userId })).rejects.toThrow();
    });
  });

  it("stays on its household when the person switches the active one", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      const tokens = await connectApp(ana.headers);
      await joinHousehold(ana.headers, bia.householdId);
      await getAuth().api.setActiveOrganization({
        headers: ana.headers,
        body: { organizationId: bia.householdId },
      });
      expect(await activeHouseholdOf(ana.headers)).toBe(bia.householdId);

      const next = await readTokens(await refresh(tokens.refresh_token));

      expect((await resolveAppAccess(db, next.access_token, new Date()))?.session.householdId).toBe(
        ana.householdId,
      );
    });
  });

  it("ends when the membership goes, and rejoining does not bring it back", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      const memberId = await joinHousehold(bia.headers, ana.householdId);
      await getAuth().api.setActiveOrganization({
        headers: bia.headers,
        body: { organizationId: ana.householdId },
      });
      const tokens = await connectApp(bia.headers);

      await db.delete(memberTable).where(eq(memberTable.id, memberId));
      await joinHousehold(bia.headers, ana.householdId);

      expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
      expect(await db.select().from(oauthConsent)).toHaveLength(0);
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
      expect(await db.select().from(oauthRefreshToken)).toHaveLength(0);
    });
  });

  it.each(["user", "household"] as const)(
    "gives nothing while the %s is pending deletion, even if its rows survived",
    async (subject) => {
      await withTestDb(async (db) => {
        const ana = await person(db, "Ana");
        const tokens = await connectApp(ana.headers);

        if (subject === "user") {
          await db.update(user).set({ deletionRequestedAt: new Date() });
        } else {
          await db.update(organization).set({ deletionRequestedAt: new Date() });
        }

        expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
        expect(await getAppConnection(db, { userId: ana.userId })).toBeNull();
        expect((await refresh(tokens.refresh_token)).status).toBe(400);
      });
    },
  );

  it("refuses an expired or malformed access token", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const tokens = await connectApp(ana.headers);

      expect(
        await resolveAppAccess(db, tokens.access_token, new Date(Date.now() + 2 * 3600 * 1000)),
      ).toBeNull();
      expect(await resolveAppAccess(db, `${tokens.access_token}x`, new Date())).toBeNull();
      expect(await resolveAppAccess(db, tokens.refresh_token, new Date())).toBeNull();
    });
  });

  it("exports that the connection exists, never a token", async () => {
    await withTestDb(async (db) => {
      const ana = await person(db, "Ana");
      const bia = await person(db, "Bia");
      await connectApp(ana.headers, "arca.balances offline_access");
      await connectApp(bia.headers);

      const rows = await listAppConnectionsForExport({ userId: ana.userId });

      expect(rows).toEqual([
        {
          appName: "Arca",
          householdId: ana.householdId,
          scopes: ["arca.balances", "offline_access"],
          authorizedAt: expect.any(Date) as Date,
        },
      ]);
    });
  });

  it.each([
    ["revoked", "createdAt"],
    ["created", "revoked"],
  ] as const)(
    "keeps a connection whose refresh token was just %s, as in the middle of a rotation",
    async (_, older) => {
      await withTestDb(async (db) => {
        const ana = await person(db, "Ana");
        await connectApp(ana.headers);
        const now = new Date();
        const twoDaysAgo = new Date(now.getTime() - 2 * DAY_MS);
        await db.update(oauthConsent).set({ createdAt: twoDaysAgo });
        await db
          .update(oauthRefreshToken)
          .set({ createdAt: now, revoked: now, [older]: twoDaysAgo });

        await pruneAppConnections(db, now);
        expect(await db.select().from(oauthConsent)).toHaveLength(1);

        await db.update(oauthRefreshToken).set({ createdAt: twoDaysAgo, revoked: twoDaysAgo });
        await pruneAppConnections(db, now);
        expect(await db.select().from(oauthConsent)).toHaveLength(0);
      });
    },
  );

  it("prunes old, unusable and spent rows and leaves a working connection", async () => {
    await withTestDb(async (db) => {
      const old = await person(db, "Old");
      const idle = await person(db, "Idle");
      const fresh = await person(db, "Fresh");
      const working = await person(db, "Working");
      await connectApp(old.headers);
      await connectApp(idle.headers);
      await connectApp(fresh.headers);
      const first = await connectApp(working.headers);
      const second = await readTokens(await refresh(first.refresh_token));
      const now = new Date();
      const age = async (userId: string, days: number) => {
        await db
          .update(oauthConsent)
          .set({ createdAt: new Date(now.getTime() - days * DAY_MS) })
          .where(eq(oauthConsent.userId, userId));
      };
      await age(old.userId, 366);
      await age(idle.userId, 2);
      await age(working.userId, 2);
      for (const userId of [idle.userId, fresh.userId]) {
        await db.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId));
      }

      await pruneAppConnections(db, now);

      const owners = (await db.select().from(oauthConsent)).map((row) => row.userId).sort();
      expect(owners).toEqual([fresh.userId, working.userId].sort());
      expect(await resolveAppAccess(db, second.access_token, now)).not.toBeNull();
      expect(await db.select().from(oauthRefreshToken)).toHaveLength(2);

      await db
        .update(oauthRefreshToken)
        .set({ revoked: new Date(now.getTime() - 31 * DAY_MS) })
        .where(eq(oauthRefreshToken.userId, working.userId));
      await age(working.userId, 0);
      await pruneAppConnections(db, now);
      // Both still carry a live access token.
      expect(await db.select().from(oauthRefreshToken)).toHaveLength(2);

      await pruneAppConnections(db, new Date(now.getTime() + 2 * 3600 * 1000));
      expect(await db.select().from(oauthAccessToken)).toHaveLength(0);
      expect(await db.select().from(oauthRefreshToken)).toHaveLength(0);
    });
  });
});
