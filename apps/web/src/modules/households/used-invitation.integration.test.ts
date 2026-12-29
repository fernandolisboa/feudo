import { beforeEach, describe, expect, it, vi } from "vitest";

const currentHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(currentHeaders.value),
}));

import { findLastFakeSentEmail, getCurrentSession, type CurrentSession } from "@/modules/auth";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import type { Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";

import { acceptInvitation, getInvitationPreview, inviteMember } from "./membership";
import type { HouseholdSession } from "./require-household-session";
import { createHousehold } from "./service";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
  currentHeaders.value = new Headers();
});

async function signedIn(
  db: Database,
  name: string,
  email: string,
): Promise<{ headers: Headers; session: CurrentSession }> {
  const headers = await signUpVerifiedUser(db, { name, email, password: "correct-horse" });
  currentHeaders.value = headers;
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("sign-in failed in test setup");
  }
  return { headers, session };
}

async function acceptedInvite(db: Database): Promise<{
  invitationId: string;
  guest: { headers: Headers; session: CurrentSession };
}> {
  const owner = await signedIn(db, "Owner", "used-invite-owner@example.com");
  const household = await createHousehold(
    { name: "Casa Azul", timeZone: "America/Sao_Paulo", reserveMultiple: 6 },
    owner.session,
    db,
    owner.headers,
  );
  if (household.status !== "ok") {
    throw new Error(`household creation failed: ${household.status}`);
  }
  currentHeaders.value = owner.headers;
  const ownerSession = (await getCurrentSession()) as HouseholdSession;
  const email = "used-invite-guest@example.com";
  const invited = await inviteMember({ email, role: "member" }, ownerSession, db, owner.headers);
  if (invited.status !== "ok") {
    throw new Error(`invite failed: ${invited.status}`);
  }
  const sent = await findLastFakeSentEmail(db, email);
  const invitationId = /\/convite\/([A-Za-z0-9_-]+)/.exec(sent?.text ?? "")?.[1] ?? "";

  const guest = await signedIn(db, "Guest", email);
  const accepted = await acceptInvitation(invitationId, guest.session, guest.headers);
  if (accepted.status !== "ok") {
    throw new Error(`accept failed: ${accepted.status}`);
  }
  return { invitationId, guest };
}

describe("getInvitationPreview for an invite already used (integration)", () => {
  it("tells the person who accepted it that they are already in the household", async () => {
    await withTestDb(async (db) => {
      const { invitationId, guest } = await acceptedInvite(db);

      const outcome = await getInvitationPreview(invitationId, guest.session, db, guest.headers);

      expect(outcome).toEqual({ status: "already_member", householdName: "Casa Azul" });
    });
  });

  it("tells a stranger nothing about it", async () => {
    await withTestDb(async (db) => {
      const { invitationId } = await acceptedInvite(db);
      const stranger = await signedIn(db, "Stranger", "used-invite-stranger@example.com");

      const outcome = await getInvitationPreview(
        invitationId,
        stranger.session,
        db,
        stranger.headers,
      );

      expect(outcome).toEqual({ status: "not_found" });
    });
  });
});
