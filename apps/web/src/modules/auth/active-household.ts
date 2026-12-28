import { and, desc, eq, isNull } from "drizzle-orm";

import { member, organization, session as sessionTable } from "./schema";

import type { Database } from "@/platform/db/client";

// A session's activeOrganizationId is only ever a hint: it can be stale
// (membership revoked or the household deleted since it was set) or absent
// (a fresh sign-in, since Better Auth does not populate it on its own). This
// re-validates it against the member table on every read, and falls back to
// the user's most recently joined household when it is missing or stale —
// this is what makes a second sign-in land back in the same household
// instead of onboarding, and what stops a removed member's still-valid
// session from resolving to a household it no longer belongs to. A household
// whose deletion is pending counts as gone for every member (ADR-0008).
export async function resolveHouseholdId(
  db: Database,
  userId: string,
  sessionId: string,
  activeOrganizationId: string | null,
): Promise<string | null> {
  const memberships = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), isNull(organization.deletionRequestedAt)))
    .orderBy(desc(member.createdAt));

  if (
    activeOrganizationId &&
    memberships.some((row) => row.organizationId === activeOrganizationId)
  ) {
    return activeOrganizationId;
  }

  const fallbackHouseholdId = memberships[0]?.organizationId ?? null;
  if (fallbackHouseholdId !== activeOrganizationId) {
    await db
      .update(sessionTable)
      .set({ activeOrganizationId: fallbackHouseholdId })
      .where(eq(sessionTable.id, sessionId));
  }
  return fallbackHouseholdId;
}
