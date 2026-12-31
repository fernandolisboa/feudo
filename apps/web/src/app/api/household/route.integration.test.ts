import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const currentHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(currentHeaders.value),
}));

import { getCurrentSession } from "@/modules/auth";
import { organization } from "@/modules/auth/schema";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import { joinHousehold, seedHousehold } from "@/modules/sync/test/with-two-users";
import { withTestDb } from "@/platform/db/test/harness";
import type { Database } from "@/platform/db/client";

import { GET } from "./route";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
  currentHeaders.value = new Headers();
});

async function signIn(db: Database): Promise<string> {
  currentHeaders.value = await signUpVerifiedUser(db, {
    name: "Dona",
    email: "watcher@example.com",
    password: "correct-horse",
  });
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("not signed in");
  }
  return session.userId;
}

describe("GET /api/household (integration)", () => {
  it("answers 401 without a session, and is never stored", async () => {
    await withTestDb(async () => {
      const response = await GET();

      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
    });
  });

  it("answers the household the session is in now, and nothing else", async () => {
    await withTestDb(async (db) => {
      const userId = await signIn(db);

      const before = await GET();
      expect(before.status).toBe(200);
      expect(before.headers.get("cache-control")).toBe("no-store");
      expect(await before.json()).toEqual({ householdId: null, userId, noticeKeys: [] });

      const householdId = await seedHousehold(db, "Casa Azul");
      await joinHousehold(db, userId, householdId, "owner");
      expect(await (await GET()).json()).toEqual({ householdId, userId, noticeKeys: [] });

      const otherId = await seedHousehold(db, "Casa Verde");
      await joinHousehold(db, userId, otherId, "owner");
      await db
        .update(organization)
        .set({ deletionRequestedAt: new Date() })
        .where(eq(organization.id, householdId));

      expect(await (await GET()).json()).toEqual({
        householdId: otherId,
        userId,
        noticeKeys: [expect.any(String)],
      });
    });
  });

  it("names a pending deletion only to that household's own people, until it is restored", async () => {
    await withTestDb(async (db) => {
      const userId = await signIn(db);
      const mine = await seedHousehold(db, "Casa Azul");
      await joinHousehold(db, userId, mine, "owner");
      const strangers = await seedHousehold(db, "Casa Alheia");
      const setDeletion = (householdId: string, deletionRequestedAt: Date | null) =>
        db
          .update(organization)
          .set({ deletionRequestedAt })
          .where(eq(organization.id, householdId));
      const noticeKeys = async () =>
        ((await (await GET()).json()) as { noticeKeys: string[] }).noticeKeys;

      await setDeletion(strangers, new Date());
      expect(await noticeKeys()).toEqual([]);

      const second = await seedHousehold(db, "Casa Verde");
      await joinHousehold(db, userId, second, "owner");
      await setDeletion(second, new Date());
      expect(await noticeKeys()).toHaveLength(1);

      await setDeletion(second, null);
      expect(await noticeKeys()).toEqual([]);
    });
  });
});
