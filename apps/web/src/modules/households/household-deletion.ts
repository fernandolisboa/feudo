import { and, asc, eq, exists, inArray, isNotNull, isNull, lte, ne, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { deletionPurgeAt, deletionPurgeCutoff } from "@feudo/core";

import { endAppConnectionsForHousehold, type CurrentSession } from "@/modules/auth";
import {
  invitation as invitationTable,
  member,
  organization,
  session as sessionTable,
  user,
} from "@/modules/auth/schema";

import { errorName } from "@/lib/error-name";
import type { SimpleOutcome } from "@/lib/outcome";
import type { Database, DatabaseOrTransaction } from "@/platform/db/client";
import type { HouseholdSession } from "./require-household-session";
import { householdSettings } from "./schema";
import { DEFAULT_TIME_ZONE } from "./validation";

// The one rule every households-wide read applies (ADR-0001, 2026-10-03): a
// household pending deletion is hidden from its members and skipped by every
// job. Only auth, which households builds on, spells it out on its own.
export function householdIsNotPendingDeletion(): SQL {
  return isNull(organization.deletionRequestedAt);
}

export type RequestHouseholdDeletionOutcome = SimpleOutcome<
  "ok" | "not_allowed" | "has_other_members" | "failed"
>;

class NotOwnerError extends Error {}
class HasOtherMembersError extends Error {}

// ADR-0008: the owner deletes the household with a 7-day grace. From now on
// it is hidden from every member (auth's session resolution skips it), its
// pending invites are gone, and nothing else changes until the purge, so a
// restore brings it back exactly as it was. The owner check reads the member
// rows under the same lock transferOwnership takes, so a transfer racing
// this request is serialised behind it. `onlyIfSoleMember` is the last
// member leaving: a member insert key-share-locks the organization row through
// its foreign key, so locking that row and counting again waits for an insert
// in flight. Members are locked before it, the order every other path takes.
export async function requestHouseholdDeletion(
  session: HouseholdSession,
  db: Database,
  now: Date,
  { onlyIfSoleMember = false }: { onlyIfSoleMember?: boolean } = {},
): Promise<RequestHouseholdDeletionOutcome> {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select({ userId: member.userId, role: member.role })
        .from(member)
        .where(eq(member.organizationId, session.householdId))
        .orderBy(member.id)
        .for("update");
      const isOwner = rows.some((row) => row.userId === session.userId && row.role === "owner");
      if (!isOwner) {
        throw new NotOwnerError();
      }
      if (onlyIfSoleMember) {
        await tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, session.householdId))
          .for("update");
        if ((await tx.$count(member, eq(member.organizationId, session.householdId))) > 1) {
          throw new HasOtherMembersError();
        }
      }
      await tx
        .update(organization)
        .set({ deletionRequestedAt: now })
        .where(
          and(eq(organization.id, session.householdId), isNull(organization.deletionRequestedAt)),
        );
      await tx
        .delete(invitationTable)
        .where(
          and(
            eq(invitationTable.organizationId, session.householdId),
            eq(invitationTable.status, "pending"),
          ),
        );
      await tx
        .update(sessionTable)
        .set({ activeOrganizationId: null })
        .where(eq(sessionTable.activeOrganizationId, session.householdId));
      await endAppConnectionsForHousehold(tx, session.householdId);
    });
  } catch (error) {
    if (error instanceof NotOwnerError) {
      return { status: "not_allowed" };
    }
    if (error instanceof HasOtherMembersError) {
      return { status: "has_other_members" };
    }
    return { status: "failed" };
  }
  return { status: "ok" };
}

export type HouseholdPendingDeletion = {
  id: string;
  name: string;
  membershipId: string;
  purgeAt: Date;
  timeZone: string;
};

// The owner's one way back to a household they asked to delete, before the
// purge.
export async function listOwnedHouseholdsPendingDeletion(
  session: CurrentSession,
  db: Database,
): Promise<HouseholdPendingDeletion[]> {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      membershipId: member.id,
      deletionRequestedAt: organization.deletionRequestedAt,
      timeZone: householdSettings.timeZone,
    })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .leftJoin(householdSettings, eq(householdSettings.householdId, organization.id))
    .where(
      and(
        eq(member.userId, session.userId),
        eq(member.role, "owner"),
        isNotNull(organization.deletionRequestedAt),
      ),
    )
    .orderBy(asc(organization.deletionRequestedAt));
  return rows.flatMap((row) =>
    row.deletionRequestedAt
      ? [
          {
            id: row.id,
            name: row.name,
            membershipId: row.membershipId,
            purgeAt: deletionPurgeAt(row.deletionRequestedAt),
            timeZone: row.timeZone ?? DEFAULT_TIME_ZONE,
          },
        ]
      : [],
  );
}

export type HouseholdDeletedByOwner = HouseholdPendingDeletion & { ownerName: string };

// What the other members are told during the grace. It takes no household id:
// only the session's own memberships are read.
export async function listMemberHouseholdsPendingDeletion(
  session: CurrentSession,
  db: Database,
): Promise<HouseholdDeletedByOwner[]> {
  const ownerMember = alias(member, "owner_member");
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      membershipId: member.id,
      ownerName: user.name,
      deletionRequestedAt: organization.deletionRequestedAt,
      timeZone: householdSettings.timeZone,
    })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .innerJoin(
      ownerMember,
      and(eq(ownerMember.organizationId, organization.id), eq(ownerMember.role, "owner")),
    )
    .innerJoin(user, eq(user.id, ownerMember.userId))
    .leftJoin(householdSettings, eq(householdSettings.householdId, organization.id))
    .where(
      and(
        eq(member.userId, session.userId),
        ne(member.role, "owner"),
        isNotNull(organization.deletionRequestedAt),
      ),
    )
    .orderBy(asc(organization.deletionRequestedAt));
  return rows.flatMap((row) =>
    row.deletionRequestedAt
      ? [
          {
            id: row.id,
            name: row.name,
            ownerName: row.ownerName,
            membershipId: row.membershipId,
            purgeAt: deletionPurgeAt(row.deletionRequestedAt),
            timeZone: row.timeZone ?? DEFAULT_TIME_ZONE,
          },
        ]
      : [],
  );
}

export type RestoreHouseholdOutcome = SimpleOutcome<"ok" | "not_found" | "failed">;

// The household id comes from a form, so the owner check is part of the
// write itself: anyone who is not that household's owner, or a household not
// pending deletion, changes nothing and learns nothing (not_found either way).
export async function restoreHousehold(
  householdId: string,
  session: CurrentSession,
  db: Database,
): Promise<RestoreHouseholdOutcome> {
  try {
    // A consent given while the deletion was being asked for could outlive the
    // request's own cleanup; the restore must not bring it to life.
    const restored = await db.transaction(async (tx) => {
      const rows = await tx
        .update(organization)
        .set({ deletionRequestedAt: null })
        .where(
          and(
            eq(organization.id, householdId),
            isNotNull(organization.deletionRequestedAt),
            exists(
              tx
                .select({ id: member.id })
                .from(member)
                .where(
                  and(
                    eq(member.organizationId, householdId),
                    eq(member.userId, session.userId),
                    eq(member.role, "owner"),
                  ),
                ),
            ),
          ),
        )
        .returning({ id: organization.id });
      if (rows.length !== 1) {
        return false;
      }
      await endAppConnectionsForHousehold(tx, householdId);
      return true;
    });
    return { status: restored ? "ok" : "not_found" };
  } catch {
    return { status: "failed" };
  }
}

export async function filterHouseholdsPendingDeletion(
  db: DatabaseOrTransaction,
  householdIds: string[],
): Promise<Set<string>> {
  if (householdIds.length === 0) {
    return new Set();
  }
  const rows = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(inArray(organization.id, householdIds), isNotNull(organization.deletionRequestedAt)),
    );
  return new Set(rows.map((row) => row.id));
}

// Deleting the organization row is the hard delete ADR-0008 describes: every
// household-scoped table cascades with it, and every account assigned to it
// becomes unassigned (bank_account.household_id is set null, and
// member_departure_trigger does the same as each membership goes), so bank
// connections survive with their users.
export async function purgeHouseholdsDueForDeletion(db: Database, now: Date): Promise<number> {
  const deleted = await db
    .delete(organization)
    .where(lte(organization.deletionRequestedAt, deletionPurgeCutoff(now)))
    .returning({ id: organization.id });
  return deleted.length;
}

export type HouseholdPurgeStep = { purged: number } | { error: string };

export async function runHouseholdPurgeStep(db: Database, now: Date): Promise<HouseholdPurgeStep> {
  try {
    return { purged: await purgeHouseholdsDueForDeletion(db, now) };
  } catch (error) {
    return { error: errorName(error) };
  }
}
