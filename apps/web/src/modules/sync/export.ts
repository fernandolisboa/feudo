import { and, eq } from "drizzle-orm";
import { accountKind, type ArcaSummaryAccount } from "@feudo/core";

import type { CurrentSession } from "@/modules/auth";
import { householdScope, type HouseholdSession } from "@/modules/households";

import { getDb } from "@/platform/db/client";
import {
  bankAccount,
  bankAccountPerson,
  bankConnection,
  bankConnectionConsent,
  bankTransaction,
  providerCredential,
} from "./schema";
import { userScope } from "./scope";

// The LGPD export's own reader (#25): everything this slice owns about the
// session's user, never a loose id. Ciphertext never leaves provider_credential
// (CLAUDE.md "never the ciphertext"), and holder/counterpart document hashes
// never leave bank_account/bank_transaction — both can be another person's
// CPF hash, so neither belongs in a file one user downloads.
export async function getSyncExportData(session: CurrentSession) {
  const db = getDb();
  const scope = userScope(session);

  const [
    providerCredentials,
    bankConnectionConsents,
    bankConnections,
    accounts,
    accountPeople,
    transactions,
  ] = await Promise.all([
    db
      .select({
        provider: providerCredential.provider,
        createdAt: providerCredential.createdAt,
        lastValidatedAt: providerCredential.lastValidatedAt,
      })
      .from(providerCredential)
      .where(eq(providerCredential.userId, scope.userId)),

    db
      .select({
        id: bankConnectionConsent.id,
        scopeVersion: bankConnectionConsent.scopeVersion,
        scopeText: bankConnectionConsent.scopeText,
        acceptedAt: bankConnectionConsent.acceptedAt,
      })
      .from(bankConnectionConsent)
      .where(eq(bankConnectionConsent.userId, scope.userId)),

    db
      .select({
        id: bankConnection.id,
        provider: bankConnection.provider,
        providerItemId: bankConnection.providerItemId,
        institutionName: bankConnection.institutionName,
        createdAt: bankConnection.createdAt,
        lastSyncedAt: bankConnection.lastSyncedAt,
        lastSyncAttemptedAt: bankConnection.lastSyncAttemptedAt,
        providerUpdatedAt: bankConnection.providerUpdatedAt,
        itemReplacedAt: bankConnection.itemReplacedAt,
        lastSyncError: bankConnection.lastSyncError,
        consentId: bankConnection.consentId,
      })
      .from(bankConnection)
      .where(eq(bankConnection.userId, scope.userId)),

    db
      .select({
        id: bankAccount.id,
        connectionId: bankAccount.connectionId,
        householdId: bankAccount.householdId,
        heldOutHouseholdId: bankAccount.heldOutHouseholdId,
        holderIsCompany: bankAccount.holderIsCompany,
        type: bankAccount.type,
        productType: bankAccount.productType,
        name: bankAccount.name,
        balanceCentavos: bankAccount.balanceCentavos,
        currency: bankAccount.currency,
        label: bankAccount.label,
        sharedSince: bankAccount.sharedSince,
        sharedKind: bankAccount.sharedKind,
        ratePpm: bankAccount.ratePpm,
        spreadPpm: bankAccount.spreadPpm,
        rateType: bankAccount.rateType,
        dueDate: bankAccount.dueDate,
        acquisitionDate: bankAccount.acquisitionDate,
        issuerName: bankAccount.issuerName,
        issuerCnpj: bankAccount.issuerCnpj,
        syncedAt: bankAccount.syncedAt,
        closedAt: bankAccount.closedAt,
        createdAt: bankAccount.createdAt,
      })
      .from(bankAccount)
      .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
      .where(eq(bankConnection.userId, scope.userId)),

    db
      .select({
        accountId: bankAccountPerson.accountId,
        householdId: bankAccountPerson.householdId,
        memberId: bankAccountPerson.memberId,
      })
      .from(bankAccountPerson)
      .innerJoin(bankAccount, eq(bankAccount.id, bankAccountPerson.accountId))
      .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
      .where(eq(bankConnection.userId, scope.userId)),

    db
      .select({
        id: bankTransaction.id,
        accountId: bankTransaction.accountId,
        date: bankTransaction.date,
        occurredAt: bankTransaction.occurredAt,
        amountCentavos: bankTransaction.amountCentavos,
        currency: bankTransaction.currency,
        description: bankTransaction.description,
        providerCategory: bankTransaction.providerCategory,
        type: bankTransaction.type,
        counterpartType: bankTransaction.counterpartType,
        syncedAt: bankTransaction.syncedAt,
        removedAt: bankTransaction.removedAt,
      })
      .from(bankTransaction)
      .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
      .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
      .where(eq(bankConnection.userId, scope.userId)),
  ]);

  return {
    providerCredentials,
    bankConnectionConsents,
    bankConnections,
    accounts: accounts.map(({ sharedKind, ...account }) => {
      const kind = accountKind(account.label, sharedKind);
      return {
        ...account,
        kind: kind === "individual" ? null : kind,
        people: accountPeople
          .filter((person) => person.accountId === account.id)
          .map(({ householdId, memberId }) => ({ householdId, memberId })),
      };
    }),
    transactions,
  };
}

export type SyncExportData = Awaited<ReturnType<typeof getSyncExportData>>;

// Every account the session's user connected that is assigned to the active
// household, closed and card ones included (ADR-0015).
export async function getOwnHouseholdAccounts(
  session: HouseholdSession,
): Promise<ArcaSummaryAccount[]> {
  return getDb()
    .select({
      id: bankAccount.id,
      type: bankAccount.type,
      productType: bankAccount.productType,
      institutionName: bankConnection.institutionName,
      name: bankAccount.name,
      balanceCentavos: bankAccount.balanceCentavos,
      currency: bankAccount.currency,
      label: bankAccount.label,
      syncedAt: bankAccount.syncedAt,
      closedAt: bankAccount.closedAt,
    })
    .from(bankAccount)
    .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
    .where(
      and(
        eq(bankConnection.userId, userScope(session).userId),
        eq(bankAccount.householdId, householdScope(session).householdId),
      ),
    );
}
