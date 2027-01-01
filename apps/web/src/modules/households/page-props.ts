import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { deletionPurgeAt, localDateOf } from "@feudo/core";

import { getDb, type Database } from "@/platform/db/client";

import type { CurrentSession } from "@/modules/auth";
import { organization } from "@/modules/auth/schema";
import { formatShortDate } from "@/lib/format-date";

import type { DeletedHouseholdNotice } from "./components/deleted-household-notices";
import type { HouseholdDeletionNotice } from "./components/household-deletion-notices";
import type { PendingHouseholdDeletionItem } from "./components/pending-household-deletions";
import {
  listMemberHouseholdsPendingDeletion,
  listOwnedHouseholdsPendingDeletion,
} from "./household-deletion";
import {
  canManageHouseholdSettings,
  getViewerRole,
  listMembers,
  listMyPendingInvitations,
  listPendingInvitations,
  getInvitationPreview as getInvitationPreviewFromMembership,
  type HouseholdRole,
  type InvitationForUser,
  type InvitationPreviewOutcome,
  type HouseholdMember,
  type PendingInvitation,
} from "./membership";
import { getHouseholdSettings, listMemberAnalysisStarts } from "./repository";
import type { HouseholdSession } from "./require-household-session";
import { householdScope } from "./scope";
import { DEFAULT_TIME_ZONE } from "./validation";

export type PeoplePageProps = {
  members: HouseholdMember[];
  viewerRole: HouseholdRole;
  canManage: boolean;
  invitations: PendingInvitation[];
  timeZone: string;
  householdId: string;
  householdName: string;
  restorableUntil: string;
  ownStarts: Record<string, string>;
  todayIso: string;
};

export type AnalysisStartProps = {
  householdId: string;
  analysisStart: string | null;
  todayIso: string;
  canManage: boolean;
  hasOwnStarts: boolean;
};

export type HouseholdDeletionProps = {
  householdId: string;
  householdName: string;
  restorableUntil: string;
};

// Assembles everything the Pessoas page renders in one call, so the page itself
// stays a thin composition of households' own components and never reaches
// past the barrel into membership.ts, repository.ts or scope.ts directly.
export async function getPeoplePageProps(session: HouseholdSession): Promise<PeoplePageProps> {
  const requestHeaders = await headers();
  const db = getDb();

  const members = await listMembers(session, requestHeaders);
  const viewer = members.find((member) => member.userId === session.userId);
  const viewerRole = viewer?.role ?? "member";
  const canManage = canManageHouseholdSettings(viewerRole);

  const invitations = canManage ? await listPendingInvitations(session, db) : [];
  const settings = await getHouseholdSettings(householdScope(session), db);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const ownStarts = await listMemberAnalysisStarts(householdScope(session), db);

  return {
    members,
    viewerRole,
    canManage,
    invitations,
    timeZone,
    householdId: session.householdId,
    householdName: await householdName(db, session.householdId),
    restorableUntil: restorableUntil(timeZone),
    ownStarts: Object.fromEntries(ownStarts.map((row) => [row.memberId, row.analysisStart])),
    todayIso: localDateOf(new Date(), timeZone),
  };
}

export async function getAnalysisStartProps(
  session: HouseholdSession,
): Promise<AnalysisStartProps> {
  const db = getDb();
  const settings = await getHouseholdSettings(householdScope(session), db);
  const ownStarts = await listMemberAnalysisStarts(householdScope(session), db);
  return {
    householdId: session.householdId,
    hasOwnStarts: ownStarts.length > 0,
    analysisStart: settings?.analysisStart ?? null,
    todayIso: localDateOf(new Date(), settings?.timeZone ?? DEFAULT_TIME_ZONE),
    canManage: canManageHouseholdSettings(await getViewerRole(session, db)),
  };
}

function restorableUntil(timeZone: string): string {
  return formatShortDate(deletionPurgeAt(new Date()), timeZone);
}

// Only the owner may delete the household; everyone else gets nothing.
export async function getHouseholdDeletionProps(
  session: HouseholdSession,
): Promise<HouseholdDeletionProps | null> {
  const db = getDb();
  if ((await getViewerRole(session, db)) !== "owner") return null;
  const settings = await getHouseholdSettings(householdScope(session), db);
  return {
    householdId: session.householdId,
    householdName: await householdName(db, session.householdId),
    restorableUntil: restorableUntil(settings?.timeZone ?? DEFAULT_TIME_ZONE),
  };
}

async function householdName(db: Database, householdId: string): Promise<string> {
  const [row] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, householdId))
    .limit(1);
  return row?.name ?? "";
}

// Used by the privacy page and /comecar: the owner's only way back to a
// household they asked to delete.
export async function getPendingHouseholdDeletions(
  session: CurrentSession,
): Promise<PendingHouseholdDeletionItem[]> {
  const households = await listOwnedHouseholdsPendingDeletion(session, getDb());
  return households.map((household) => ({
    id: household.id,
    name: household.name,
    purgeDate: formatShortDate(household.purgeAt, household.timeZone),
  }));
}

// Used by the privacy page and /comecar: what a member who is not the owner is
// told about a household being deleted.
export async function getHouseholdDeletionNotices(
  session: CurrentSession,
): Promise<HouseholdDeletionNotice[]> {
  const households = await listMemberHouseholdsPendingDeletion(session, getDb());
  return households.map((household) => ({
    id: household.id,
    householdName: household.name,
    ownerName: household.ownerName,
    restorableUntil: formatShortDate(household.purgeAt, household.timeZone),
  }));
}

// Used by the app shell. The key carries the viewer's membership and the purge
// date, so a dismissal never hides another person's notice or a later deletion.
export async function getDeletedHouseholdNotices(
  session: CurrentSession,
): Promise<DeletedHouseholdNotice[]> {
  const db = getDb();
  const [owned, joined] = await Promise.all([
    listOwnedHouseholdsPendingDeletion(session, db),
    listMemberHouseholdsPendingDeletion(session, db),
  ]);
  return [...owned, ...joined].map((household) => ({
    key: `${household.membershipId}:${String(household.purgeAt.getTime())}`,
    householdName: household.name,
  }));
}

// Used by onboarding's "Tenho um convite" tab.
export async function getOnboardingInvites(): Promise<InvitationForUser[]> {
  const requestHeaders = await headers();
  return listMyPendingInvitations(requestHeaders);
}

// Used by /convite/[id]: wraps membership.ts's getInvitationPreview with the
// headers and database connection a Server Component page never has to
// thread through itself.
export async function getInvitationPreview(
  invitationId: string,
  session: CurrentSession | null,
): Promise<InvitationPreviewOutcome> {
  const requestHeaders = await headers();
  const db = getDb();
  return getInvitationPreviewFromMembership(invitationId, session, db, requestHeaders);
}
