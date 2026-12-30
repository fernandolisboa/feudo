import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member } from "@/modules/auth/schema";
import { seedUser, withTwoUsers } from "@/modules/sync/test/with-two-users";

import type { Database } from "@/platform/db/client";
import { requestHouseholdDeletion } from "./household-deletion";
import { transferOwnership } from "./membership";
import type { HouseholdSession } from "./require-household-session";

type Write = (db: Database, session: HouseholdSession, otherMemberId: string) => Promise<unknown>;

const writes: [string, Write][] = [
  ["an ownership transfer", (db, session, other) => transferOwnership(other, session, db)],
  ["a household deletion", (db, session) => requestHouseholdDeletion(session, db, new Date())],
];

describe("the order a household's member rows are locked in", () => {
  it.each(writes)("is by id for %s, whatever order they were stored in", async (_, write) => {
    await withTwoUsers(async ({ db, userA: owner, householdA: householdId }) => {
      const other = await seedUser(db, "Caio", householdId, "member");
      await db
        .update(member)
        .set({ id: `z-${crypto.randomUUID()}` })
        .where(eq(member.userId, owner.id));
      const otherMemberId = `a-${crypto.randomUUID()}`;
      await db.update(member).set({ id: otherMemberId }).where(eq(member.userId, other.id));

      let writing: Promise<unknown> | undefined;
      await db.transaction(async (holding) => {
        await holding.select().from(member).where(eq(member.id, otherMemberId)).for("update");
        writing = write(db, owner.session, otherMemberId);
        await new Promise((resolve) => setTimeout(resolve, 500));

        const free = await holding
          .select({ userId: member.userId })
          .from(member)
          .where(eq(member.organizationId, householdId))
          .orderBy(asc(member.id))
          .for("update", { skipLocked: true });

        expect(free.map(({ userId }) => userId)).toEqual([other.id, owner.id]);
      });

      expect(await writing).toMatchObject({ status: "ok" });
    });
  });
});
