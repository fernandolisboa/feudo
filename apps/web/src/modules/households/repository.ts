import { and, eq } from "drizzle-orm";

import { member } from "@/modules/auth/schema";

import { householdSettings, memberAnalysisStart } from "./schema";

import type { Database } from "@/platform/db/client";
import type { HouseholdScope } from "./scope";

export type HouseholdSettings = {
  timeZone: string;
  reserveMultiple: number;
  analysisStart: string | null;
};

export type NewHouseholdSettings = Omit<HouseholdSettings, "analysisStart"> & {
  analysisStart?: string | null;
};

export class HouseholdSettingsUpdateFailedError extends Error {
  constructor(householdId: string) {
    super(`No household_settings row exists for household ${householdId}.`);
    this.name = "HouseholdSettingsUpdateFailedError";
  }
}

// Every repository is constructed with the household taken from the session
// (ADR-0001): no method below accepts a household id, only the scope closed
// over at construction time.
export function createHouseholdSettingsRepository(scope: HouseholdScope) {
  return {
    async get(db: Database): Promise<HouseholdSettings | undefined> {
      const rows = await db
        .select({
          timeZone: householdSettings.timeZone,
          reserveMultiple: householdSettings.reserveMultiple,
          analysisStart: householdSettings.analysisStart,
        })
        .from(householdSettings)
        .where(eq(householdSettings.householdId, scope.householdId))
        .limit(1);
      return rows[0];
    },

    async create(db: Database, settings: NewHouseholdSettings): Promise<void> {
      await db.insert(householdSettings).values({ householdId: scope.householdId, ...settings });
    },

    async update(db: Database, patch: Partial<HouseholdSettings>): Promise<void> {
      if (Object.keys(patch).length === 0) {
        return;
      }
      const updated = await db
        .update(householdSettings)
        .set(patch)
        .where(eq(householdSettings.householdId, scope.householdId))
        .returning({ householdId: householdSettings.householdId });
      if (updated.length === 0) {
        throw new HouseholdSettingsUpdateFailedError(scope.householdId);
      }
    },
  };
}

export type HouseholdSettingsRepository = ReturnType<typeof createHouseholdSettingsRepository>;

export async function getHouseholdSettings(
  scope: HouseholdScope,
  db: Database,
): Promise<HouseholdSettings | undefined> {
  return createHouseholdSettingsRepository(scope).get(db);
}

export async function updateReserveMultiple(
  scope: HouseholdScope,
  reserveMultiple: number,
  db: Database,
): Promise<void> {
  await createHouseholdSettingsRepository(scope).update(db, { reserveMultiple });
}

export type MemberAnalysisStart = { memberId: string; userId: string; analysisStart: string };

export function createMemberAnalysisStartRepository(scope: HouseholdScope) {
  const membershipHere = (memberId: string) =>
    and(eq(member.id, memberId), eq(member.organizationId, scope.householdId));
  const rowOf = (memberId: string) =>
    and(
      eq(memberAnalysisStart.householdId, scope.householdId),
      eq(memberAnalysisStart.memberId, memberId),
    );

  async function isMember(db: Database, memberId: string): Promise<boolean> {
    const rows = await db.select({ id: member.id }).from(member).where(membershipHere(memberId));
    return rows.length > 0;
  }

  return {
    async list(db: Database): Promise<MemberAnalysisStart[]> {
      return db
        .select({
          memberId: member.id,
          userId: member.userId,
          analysisStart: memberAnalysisStart.analysisStart,
        })
        .from(memberAnalysisStart)
        .innerJoin(
          member,
          and(
            eq(member.id, memberAnalysisStart.memberId),
            eq(member.organizationId, memberAnalysisStart.householdId),
          ),
        )
        .where(eq(memberAnalysisStart.householdId, scope.householdId));
    },

    async set(db: Database, memberId: string, analysisStart: string): Promise<"ok" | "not_member"> {
      if (!(await isMember(db, memberId))) return "not_member";
      await db
        .insert(memberAnalysisStart)
        .values({ householdId: scope.householdId, memberId, analysisStart })
        .onConflictDoUpdate({
          target: [memberAnalysisStart.householdId, memberAnalysisStart.memberId],
          set: { analysisStart },
        });
      return "ok";
    },

    async clear(db: Database, memberId: string): Promise<"ok" | "not_member"> {
      if (!(await isMember(db, memberId))) return "not_member";
      await db.delete(memberAnalysisStart).where(rowOf(memberId));
      return "ok";
    },
  };
}

export async function listMemberAnalysisStarts(
  scope: HouseholdScope,
  db: Database,
): Promise<MemberAnalysisStart[]> {
  return createMemberAnalysisStartRepository(scope).list(db);
}
