import { deletionPurgeAt } from "@feudo/core";

import { getDb } from "@/platform/db/client";
import { formatShortDate, formatShortDateTime } from "@/lib/format-date";
import { lastFinancialDataAccessByUser } from "@/modules/audit";
import {
  getAppConnection,
  getCurrentSession,
  getPendingAccountDeletion,
  type ConnectedAppScope,
  type CurrentSession,
} from "@/modules/auth";
import {
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  householdScope,
  timeZoneForDepartingUser,
  type HouseholdSession,
} from "@/modules/households";

import { ROUTES } from "@/lib/routes";
import { previewAccountDeletion } from "./service";
import { arcaScopeLabel } from "./arca-scope-label";
import {
  summarizeHouseholdForDeletion,
  type DeleteAccountHouseholdSummary,
} from "./summarize-household";

export type DeleteAccountSectionProps = {
  viewerId: string;
  restorableUntil: string;
  households: DeleteAccountHouseholdSummary[];
  othersAreTold: boolean;
};

export async function getDeleteAccountSectionProps(
  session: CurrentSession,
): Promise<DeleteAccountSectionProps> {
  const [households, timeZone] = await Promise.all([
    previewAccountDeletion(session, getDb()),
    timeZoneForDepartingUser(getDb(), session.userId),
  ]);
  return {
    viewerId: session.userId,
    restorableUntil: formatShortDate(deletionPurgeAt(new Date()), timeZone),
    households: households.map(summarizeHouseholdForDeletion),
    othersAreTold: households.some((household) => household.otherMembers.length > 0),
  };
}

export type AccountDeletionPendingPage =
  | { status: "redirect"; to: string }
  | { status: "pending"; purgeDate: string }
  | { status: "signed_out" };

// The cancel page serves both a user signed in only to cancel and someone
// who was just signed out by their own request; anyone else has no business
// there.
export async function getAccountDeletionPendingPage(): Promise<AccountDeletionPendingPage> {
  const pending = await getPendingAccountDeletion();
  if (pending) {
    return {
      status: "pending",
      purgeDate: formatShortDate(
        deletionPurgeAt(pending.deletionRequestedAt),
        await timeZoneForDepartingUser(getDb(), pending.userId),
      ),
    };
  }
  if (await getCurrentSession()) {
    return { status: "redirect", to: ROUTES.home };
  }
  return { status: "signed_out" };
}

export type ArcaConnectionView = {
  appName: string;
  householdName: string;
  scopeLabels: string[];
  connectedOn: string;
  validUntil: string;
  lastRead: string | null;
};

export async function getArcaConnectionView(
  session: HouseholdSession,
): Promise<ArcaConnectionView | null> {
  const db = getDb();
  const connection = await getAppConnection(db, session);
  if (!connection) {
    return null;
  }
  const [settings, lastReadAt] = await Promise.all([
    getHouseholdSettings(householdScope(session), db),
    lastFinancialDataAccessByUser(session, "arca_connection", connection.connectedAt),
  ]);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;

  return {
    appName: connection.appName,
    householdName: connection.householdName,
    scopeLabels: connection.scopes
      .map((scope: ConnectedAppScope) => arcaScopeLabel(scope))
      .filter((label) => label !== null),
    connectedOn: formatShortDate(connection.connectedAt, timeZone),
    validUntil: formatShortDate(connection.expiresAt, timeZone),
    lastRead: lastReadAt ? formatShortDateTime(lastReadAt, timeZone) : null,
  };
}
