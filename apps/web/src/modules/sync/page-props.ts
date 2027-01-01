import { headers } from "next/headers";
import { HOUSEHOLD_CURRENCY } from "@feudo/core";

import { getDb } from "@/platform/db/client";
import { recordFinancialDataAccess } from "@/modules/audit";
import type { HouseholdSession, HouseholdSummary } from "@/modules/households";
import {
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  householdScope,
  listHouseholds,
} from "@/modules/households";

import {
  createHouseholdAccountsRepository,
  createSyncUserRepository,
  type ConnectionSummary,
  type HouseholdAccount,
  type HouseholdMember,
  type OwnedAccount,
} from "./repository";
import { listRepeatedPairs, listSeparateAnswers, type RepeatedPair } from "./repeated-accounts";
import { userScope } from "./scope";
import { getManualSyncQuota, type ManualSyncQuota } from "./service";

export type AccountsSectionProps = {
  householdId: string;
  domesticAccounts: HouseholdAccount[];
  foreignAccounts: HouseholdAccount[];
  members: HouseholdMember[];
  connections: ConnectionSummary[];
  ownedAccounts: OwnedAccount[];
  ownHouseholds: HouseholdSummary[];
  hasCredentials: boolean;
  credentialsSavedAt: Date | null;
  viewerUserId: string;
  timeZone: string;
  now: Date;
  analysisStart: string | null;
  manualSyncQuota: ManualSyncQuota;
  repeatedPairs: RepeatedPair[];
  separateAnswers: RepeatedPair[];
};

// Everything Finanças > Contas renders, so the page stays a composition of this
// slice's components (ADR-0011). The access is recorded only after every read
// succeeded (ADR-0008); it is the balances' half of the overview, so same kind.
export async function getAccountsSectionProps(
  session: HouseholdSession,
): Promise<AccountsSectionProps> {
  const db = getDb();
  const userRepository = createSyncUserRepository(userScope(session));
  const householdAccounts = createHouseholdAccountsRepository(
    householdScope(session),
    userScope(session),
  );
  const [accounts, members, connections, ownedAccounts, ownHouseholds, credential, settings] =
    await Promise.all([
      householdAccounts.list(db),
      householdAccounts.listMembers(db),
      userRepository.listConnections(db),
      userRepository.listOwnedAccounts(db),
      listHouseholds(await headers()),
      userRepository.getCredential(db),
      getHouseholdSettings(householdScope(session), db),
    ]);

  const now = new Date();
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const [manualSyncQuota, repeatedPairs, separateAnswers] = await Promise.all([
    getManualSyncQuota(householdScope(session), db, { now, timeZone }),
    listRepeatedPairs(householdScope(session), session, db, now),
    listSeparateAnswers(householdScope(session), session, db),
  ]);

  await recordFinancialDataAccess(session, "overview");

  // Only BRL accounts ever enter a household total (#12); the split is made
  // here, once, so no component decides which currency counts.
  // HOUSEHOLD_CURRENCY lives in packages/core/src/money (ADR-0002) so core's
  // own dashboard reads the same constant.
  return {
    householdId: session.householdId,
    domesticAccounts: accounts.filter((account) => account.currency === HOUSEHOLD_CURRENCY),
    foreignAccounts: accounts.filter((account) => account.currency !== HOUSEHOLD_CURRENCY),
    members,
    connections,
    ownedAccounts,
    ownHouseholds,
    hasCredentials: credential !== undefined,
    credentialsSavedAt: credential?.lastValidatedAt ?? null,
    viewerUserId: session.userId,
    timeZone,
    now,
    analysisStart: settings?.analysisStart ?? null,
    manualSyncQuota,
    repeatedPairs,
    separateAnswers,
  };
}
