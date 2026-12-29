import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { getAuth, resolveAppAccess, type CurrentSession } from "@/modules/auth";
import { member, oauthConsent } from "@/modules/auth/schema";
import {
  AUTH_ORIGIN,
  connectApp,
  createHousehold,
  joinHousehold,
  refresh,
  userIdOf,
} from "@/modules/auth/test/connect-app";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import { withTestDb } from "@/platform/db/test/harness";

import { requestHouseholdDeletion, restoreHousehold } from "./household-deletion";
import { leaveHousehold, removeMember } from "./membership";

import type { Database } from "@/platform/db/client";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

type Person = { headers: Headers; session: CurrentSession & { householdId: string } };

async function signedIn(db: Database, name: string): Promise<Person> {
  const email = `${name.toLowerCase()}@example.com`;
  const headers = await signUpVerifiedUser(db, { name, email, password: "correct-horse" });
  const householdId = await createHousehold(headers, `Casa ${name}`);
  return {
    headers,
    session: {
      userId: await userIdOf(headers),
      name,
      email,
      householdId,
      theme: "caderno",
      layout: "sidebar",
      termsVersion: "",
    },
  };
}

async function ownerWithConnectedMember(db: Database) {
  const owner = await signedIn(db, "Ana");
  const guest = await signedIn(db, "Bia");
  const memberId = await joinHousehold(guest.headers, owner.session.householdId);
  await getAuth().api.setActiveOrganization({
    headers: guest.headers,
    body: { organizationId: owner.session.householdId },
  });
  const ownerTokens = await connectApp(owner.headers);
  const guestTokens = await connectApp(guest.headers);
  const guestInOwners: Person = {
    headers: guest.headers,
    session: { ...guest.session, householdId: owner.session.householdId },
  };
  return { owner, guest: guestInOwners, memberId, ownerTokens, guestTokens };
}

async function assertGone(
  db: Database,
  tokens: { access_token: string; refresh_token: string },
): Promise<void> {
  expect(await resolveAppAccess(db, tokens.access_token, new Date())).toBeNull();
  expect((await refresh(tokens.refresh_token)).status).toBe(400);
}

describe("households and connected apps (integration)", () => {
  it("ends a member's connection when they leave, and only theirs", async () => {
    await withTestDb(async (db) => {
      const { guest, ownerTokens, guestTokens } = await ownerWithConnectedMember(db);

      expect((await leaveHousehold(guest.session, db, guest.headers, new Date())).status).toBe(
        "ok",
      );

      await assertGone(db, guestTokens);
      expect(await resolveAppAccess(db, ownerTokens.access_token, new Date())).not.toBeNull();
    });
  });

  it("ends a member's connection when they are removed", async () => {
    await withTestDb(async (db) => {
      const { owner, guest, memberId, guestTokens } = await ownerWithConnectedMember(db);

      expect((await removeMember(memberId, owner.session, owner.headers)).status).toBe("ok");

      await assertGone(db, guestTokens);
      expect(
        await db
          .select()
          .from(member)
          .where(
            and(
              eq(member.userId, guest.session.userId),
              eq(member.organizationId, owner.session.householdId),
            ),
          ),
      ).toHaveLength(0);
    });
  });

  it("ends every connection to a household at its deletion request, and a restore does not revive them", async () => {
    await withTestDb(async (db) => {
      const { owner, ownerTokens, guestTokens } = await ownerWithConnectedMember(db);

      const outcome = await requestHouseholdDeletion(owner.session, db, new Date());
      expect(outcome.status).toBe("ok");
      expect((await restoreHousehold(owner.session.householdId, owner.session, db)).status).toBe(
        "ok",
      );

      expect(await db.select().from(oauthConsent)).toHaveLength(0);
      await assertGone(db, ownerTokens);
      await assertGone(db, guestTokens);
    });
  });

  it("ends connections that slipped in during the grace when the household is restored", async () => {
    await withTestDb(async (db) => {
      const { owner, ownerTokens } = await ownerWithConnectedMember(db);
      const slipped = await db.select().from(oauthConsent);
      await requestHouseholdDeletion(owner.session, db, new Date());
      await db.insert(oauthConsent).values(slipped);

      expect((await restoreHousehold(owner.session.householdId, owner.session, db)).status).toBe(
        "ok",
      );

      expect(await db.select().from(oauthConsent)).toHaveLength(0);
      expect(await resolveAppAccess(db, ownerTokens.access_token, new Date())).toBeNull();
    });
  });

  it("keeps the connections when a restore changes nothing", async () => {
    await withTestDb(async (db) => {
      const { owner, guest } = await ownerWithConnectedMember(db);

      expect((await restoreHousehold(owner.session.householdId, owner.session, db)).status).toBe(
        "not_found",
      );
      expect((await restoreHousehold(owner.session.householdId, guest.session, db)).status).toBe(
        "not_found",
      );

      expect(await db.select().from(oauthConsent)).toHaveLength(2);
    });
  });
});
