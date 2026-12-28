import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { user } from "@/modules/auth/schema";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";
import { getDb } from "@/platform/db/client";

import { lastFinancialDataAccessByUser, recordAccessWithinQuota } from "./service";
import { financialDataAccess } from "./schema";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const quota = () => ({ limit: 3, now: new Date(), windowMs: WINDOW_MS });

describe("recordAccessWithinQuota (integration)", () => {
  it("serializes a burst of concurrent calls for the same user: exactly one gets past the limit, the rest are refused and read nothing", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      for (let i = 0; i < 2; i += 1) {
        await db
          .insert(financialDataAccess)
          .values({ householdId: userA.session.householdId, userId: userA.id, kind: "export" });
      }

      let reads = 0;
      const outcomes = await Promise.all(
        Array.from({ length: 5 }, () =>
          recordAccessWithinQuota(userA.session, "export", quota(), () => {
            reads += 1;
            return Promise.resolve("document");
          }),
        ),
      );

      expect(outcomes.filter((outcome) => outcome.status === "ok")).toHaveLength(1);
      expect(outcomes.filter((outcome) => outcome.status === "limited")).toHaveLength(4);
      expect(reads).toBe(1);

      const rows = await db
        .select()
        .from(financialDataAccess)
        .where(eq(financialDataAccess.userId, userA.id));
      expect(rows.filter((row) => row.kind === "export")).toHaveLength(3);
    });
  });

  it("does not hang when a burst fills the pool while the holder's read needs it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      for (let i = 0; i < 2; i += 1) {
        await db
          .insert(financialDataAccess)
          .values({ householdId: userA.session.householdId, userId: userA.id, kind: "export" });
      }

      let reads = 0;
      const outcomes = await Promise.allSettled(
        Array.from({ length: 12 }, () =>
          recordAccessWithinQuota(userA.session, "export", quota(), async () => {
            reads += 1;
            await Promise.all(
              Array.from({ length: 4 }, () => getDb().select({ id: user.id }).from(user)),
            );
            return "document";
          }),
        ),
      );

      const fulfilled = outcomes.flatMap((outcome) =>
        outcome.status === "fulfilled" ? [outcome.value] : [],
      );
      expect(fulfilled.filter((outcome) => outcome.status === "ok")).toHaveLength(1);
      expect(reads).toBe(1);
      const rows = await db
        .select()
        .from(financialDataAccess)
        .where(eq(financialDataAccess.userId, userA.id));
      expect(rows.filter((row) => row.kind === "export")).toHaveLength(3);
    });
  }, 30_000);

  it("never locks or counts another user's rows", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await db.insert(financialDataAccess).values(
        Array.from({ length: 3 }, () => ({
          householdId: userB.session.householdId,
          userId: userB.id,
          kind: "export" as const,
        })),
      );

      const outcome = await recordAccessWithinQuota(userA.session, "export", quota(), () =>
        Promise.resolve("document"),
      );

      expect(outcome).toEqual({ status: "ok", value: "document" });
    });
  });

  it("says when the oldest access inside the window leaves it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const now = new Date("2026-12-10T12:00:00.000Z");
      await db.insert(financialDataAccess).values(
        ["2026-12-09T11:00:00.000Z", "2026-12-09T15:00:00.000Z", "2026-12-10T08:00:00.000Z"]
          .concat("2026-12-10T09:00:00.000Z")
          .map((accessedAt) => ({
            householdId: userA.session.householdId,
            userId: userA.id,
            kind: "export" as const,
            accessedAt: new Date(accessedAt),
          })),
      );

      const outcome = await recordAccessWithinQuota(
        userA.session,
        "export",
        { limit: 3, now, windowMs: WINDOW_MS },
        () => Promise.resolve("document"),
      );

      expect(outcome).toEqual({
        status: "limited",
        retryAt: new Date("2026-12-10T15:00:00.000Z"),
      });
    });
  });
});

describe("lastFinancialDataAccessByUser (integration)", () => {
  it("returns the person's latest access of the kind since a moment, in any household", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdB }) => {
      await joinHousehold(db, userA.id, householdB);
      const row = (
        userId: string,
        householdId: string,
        kind: "export" | "reserve",
        day: string,
      ) => ({
        userId,
        householdId,
        kind,
        accessedAt: new Date(`2026-12-${day}T12:00:00.000Z`),
      });
      await db
        .insert(financialDataAccess)
        .values([
          row(userA.id, userA.session.householdId, "export", "02"),
          row(userA.id, householdB, "export", "05"),
          row(userA.id, householdB, "reserve", "08"),
          row(userB.id, householdB, "export", "09"),
        ]);

      const since = new Date("2026-12-01T00:00:00.000Z");
      expect(await lastFinancialDataAccessByUser(userA.session, "export", since)).toEqual(
        new Date("2026-12-05T12:00:00.000Z"),
      );
      expect(
        await lastFinancialDataAccessByUser(
          userA.session,
          "export",
          new Date("2026-12-06T00:00:00.000Z"),
        ),
      ).toBeNull();
    });
  });
});
