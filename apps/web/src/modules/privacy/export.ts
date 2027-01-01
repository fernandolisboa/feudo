import type { HouseholdSession } from "@/modules/households";
import { getAiSettingsForExport } from "@/modules/analysis";
import { listFinancialDataAccessForExport } from "@/modules/audit";
import { listAppConnectionsForExport } from "@/modules/auth";
import { getHouseholdMembershipsForExport } from "@/modules/households";
import { getLedgerExportAnnotations } from "@/modules/ledger";
import { getPushSubscriptionsForExport } from "@/modules/notifications";
import { getReserveMarksForExport } from "@/modules/reserve";
import { getTourExportData } from "@/modules/shell";
import { getSyncExportData, type SyncExportData } from "@/modules/sync";

import { getDb } from "@/platform/db/client";
import { getExportUser, listExportSessions } from "./repository";

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

export type ExportDocument = {
  formatVersion: 1;
  exportedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    createdAt: string;
    termsVersion: string;
    termsAcceptedAt: string;
    theme: string;
    layout: string;
  };
  sessions: Array<{
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
    ipAddress: string | null;
    userAgent: string | null;
  }>;
  tours: {
    autoStart: boolean;
    items: Array<{ tourId: string; tourVersion: number; outcome: string; updatedAt: string }>;
  };
  households: Array<{
    householdId: string;
    name: string;
    role: string;
    joinedAt: string;
    deletionPending: boolean;
    ownAnalysisStart: string | null;
  }>;
  providerCredentials: Array<{ provider: string; createdAt: string; lastValidatedAt: string }>;
  bankConnectionConsents: Array<{
    id: string;
    scopeVersion: string;
    scopeText: string;
    acceptedAt: string;
  }>;
  bankConnections: Array<{
    id: string;
    provider: string;
    providerItemId: string;
    institutionName: string;
    createdAt: string;
    lastSyncedAt: string | null;
    lastSyncAttemptedAt: string | null;
    providerUpdatedAt: string | null;
    itemReplacedAt: string | null;
    lastSyncError: string | null;
    consentId: string;
  }>;
  accounts: Array<{
    id: string;
    connectionId: string;
    householdId: string | null;
    type: string;
    productType: string | null;
    name: string;
    balanceCentavos: number;
    currency: string;
    label: string;
    sharedSince: string | null;
    kind: SyncExportData["accounts"][number]["kind"];
    people: Array<{ householdId: string; memberId: string }>;
    ratePpm: number | null;
    spreadPpm: number | null;
    issuerName: string | null;
    issuerCnpj: string | null;
    rateType: string | null;
    dueDate: string | null;
    acquisitionDate: string | null;
    syncedAt: string;
    closedAt: string | null;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    accountId: string;
    date: string;
    occurredAt: string | null;
    amountCentavos: number;
    currency: string;
    description: string;
    providerCategory: string | null;
    type: string;
    counterpartType: string | null;
    syncedAt: string;
    removedAt: string | null;
  }>;
  annotations: {
    categorizations: Array<{
      transactionId: string;
      productSubcategoryId: string | null;
      householdSubcategoryId: string | null;
      householdSubcategoryName: string | null;
      categorizedAt: string;
    }>;
    internalTransferMarks: Array<{
      transactionId: string;
      isInternalTransfer: boolean;
      markedAt: string;
    }>;
    categorizationRules: Array<{
      id: string;
      householdId: string;
      pattern: string;
      direction: string | null;
      amountCentavos: number | null;
      amountCurrency: string | null;
      productSubcategoryId: string | null;
      householdSubcategoryId: string | null;
      createdAt: string;
    }>;
    reserveMarks: Array<{
      householdId: string;
      accountId: string;
      isReserve: boolean;
      liquidity: string | null;
      institutionId: string | null;
      updatedAt: string;
    }>;
    transactionLinks: Array<{
      debitTransactionId: string;
      creditTransactionId: string;
      kind: string;
      linkedAt: string;
    }>;
  };
  financialDataAccess: Array<{ householdId: string; kind: string; accessedAt: string }>;
  pushSubscriptions: Array<{ pushService: string; createdAt: string }>;
  aiSettings: Array<{
    householdId: string;
    monthlyFamily: string;
    onDemandFamily: string;
    categorySuggestionFamily: string;
    hasKey: boolean;
    updatedAt: string;
  }>;
  connectedApps: Array<{
    app: string;
    householdId: string;
    scopes: string[];
    authorizedAt: string;
  }>;
};

export class ExportUserMissingError extends Error {
  constructor(userId: string) {
    super(`No user row for session user ${userId}; the export cannot proceed.`);
    this.name = "ExportUserMissingError";
  }
}

// Composes every slice's single export reader (ADR-0011, amendment #25):
// one DB read path per slice, all run in parallel, since none of them write
// and none depends on another's result. Every reader takes the full
// session, so nothing here can be tricked into reading another user's rows
// with a loose id. Sessions are read here directly off auth's schema, the
// same carve-out as the "user" row below (ADR-0011's amendment already lets
// this slice read that table itself).
export async function buildExportDocument(
  session: HouseholdSession,
  exportedAt: Date,
): Promise<ExportDocument> {
  const [
    userRow,
    sessions,
    tours,
    households,
    sync,
    ledger,
    reserveMarks,
    financialDataAccess,
    pushSubscriptions,
    aiSettings,
    connectedApps,
  ] = await Promise.all([
    getExportUser(getDb(), session.userId),
    listExportSessions(getDb(), session.userId),
    getTourExportData(session),
    getHouseholdMembershipsForExport(session),
    getSyncExportData(session),
    getLedgerExportAnnotations(session),
    getReserveMarksForExport(session),
    listFinancialDataAccessForExport(session),
    getPushSubscriptionsForExport(session),
    getAiSettingsForExport(session),
    listAppConnectionsForExport(session),
  ]);

  if (!userRow) {
    throw new ExportUserMissingError(session.userId);
  }

  return {
    formatVersion: 1,
    exportedAt: exportedAt.toISOString(),
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      emailVerified: userRow.emailVerified,
      createdAt: userRow.createdAt.toISOString(),
      termsVersion: userRow.termsVersion,
      termsAcceptedAt: userRow.termsAcceptedAt.toISOString(),
      theme: userRow.theme,
      layout: userRow.layout,
    },
    sessions: sessions.map((entry) => ({
      createdAt: entry.createdAt.toISOString(),
      updatedAt: entry.updatedAt.toISOString(),
      expiresAt: entry.expiresAt.toISOString(),
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
    })),
    tours: {
      autoStart: tours.toursAutoStart,
      items: tours.tours.map((tour) => ({
        tourId: tour.tourId,
        tourVersion: tour.tourVersion,
        outcome: tour.outcome,
        updatedAt: tour.updatedAt.toISOString(),
      })),
    },
    households: households.map((household) => ({
      householdId: household.householdId,
      name: household.name,
      role: household.role,
      joinedAt: household.joinedAt.toISOString(),
      deletionPending: household.deletionPending,
      ownAnalysisStart: household.ownAnalysisStart,
    })),
    providerCredentials: sync.providerCredentials.map((credential) => ({
      provider: credential.provider,
      createdAt: credential.createdAt.toISOString(),
      lastValidatedAt: credential.lastValidatedAt.toISOString(),
    })),
    bankConnectionConsents: sync.bankConnectionConsents.map((consent) => ({
      id: consent.id,
      scopeVersion: consent.scopeVersion,
      scopeText: consent.scopeText,
      acceptedAt: consent.acceptedAt.toISOString(),
    })),
    bankConnections: sync.bankConnections.map((connection) => ({
      id: connection.id,
      provider: connection.provider,
      providerItemId: connection.providerItemId,
      institutionName: connection.institutionName,
      createdAt: connection.createdAt.toISOString(),
      lastSyncedAt: isoOrNull(connection.lastSyncedAt),
      lastSyncAttemptedAt: isoOrNull(connection.lastSyncAttemptedAt),
      providerUpdatedAt: isoOrNull(connection.providerUpdatedAt),
      itemReplacedAt: isoOrNull(connection.itemReplacedAt),
      lastSyncError: connection.lastSyncError,
      consentId: connection.consentId,
    })),
    accounts: sync.accounts.map((account) => ({
      id: account.id,
      connectionId: account.connectionId,
      householdId: account.householdId,
      type: account.type,
      productType: account.productType,
      name: account.name,
      balanceCentavos: account.balanceCentavos,
      currency: account.currency,
      label: account.label,
      sharedSince: account.sharedSince,
      kind: account.kind,
      people: account.people,
      ratePpm: account.ratePpm,
      spreadPpm: account.spreadPpm,
      issuerName: account.issuerName,
      issuerCnpj: account.issuerCnpj,
      rateType: account.rateType,
      dueDate: account.dueDate,
      acquisitionDate: account.acquisitionDate,
      syncedAt: account.syncedAt.toISOString(),
      closedAt: isoOrNull(account.closedAt),
      createdAt: account.createdAt.toISOString(),
    })),
    transactions: sync.transactions.map((transaction) => ({
      id: transaction.id,
      accountId: transaction.accountId,
      date: transaction.date,
      occurredAt: isoOrNull(transaction.occurredAt),
      amountCentavos: transaction.amountCentavos,
      currency: transaction.currency,
      description: transaction.description,
      providerCategory: transaction.providerCategory,
      type: transaction.type,
      counterpartType: transaction.counterpartType,
      syncedAt: transaction.syncedAt.toISOString(),
      removedAt: isoOrNull(transaction.removedAt),
    })),
    annotations: {
      categorizations: ledger.categorizations.map((categorization) => ({
        transactionId: categorization.transactionId,
        productSubcategoryId: categorization.productSubcategoryId,
        householdSubcategoryId: categorization.householdSubcategoryId,
        householdSubcategoryName: categorization.householdSubcategoryName,
        categorizedAt: categorization.categorizedAt.toISOString(),
      })),
      internalTransferMarks: ledger.internalTransferMarks.map((mark) => ({
        transactionId: mark.transactionId,
        isInternalTransfer: mark.isInternalTransfer,
        markedAt: mark.markedAt.toISOString(),
      })),
      categorizationRules: ledger.categorizationRules.map((rule) => ({
        id: rule.id,
        householdId: rule.householdId,
        pattern: rule.pattern,
        direction: rule.direction,
        amountCentavos: rule.amountCentavos,
        amountCurrency: rule.amountCurrency,
        productSubcategoryId: rule.productSubcategoryId,
        householdSubcategoryId: rule.householdSubcategoryId,
        createdAt: rule.createdAt.toISOString(),
      })),
      reserveMarks: reserveMarks.map((mark) => ({
        householdId: mark.householdId,
        accountId: mark.accountId,
        isReserve: mark.isReserve,
        liquidity: mark.liquidity,
        institutionId: mark.institutionId,
        updatedAt: mark.updatedAt.toISOString(),
      })),
      transactionLinks: ledger.transactionLinks.map((link) => ({
        debitTransactionId: link.debitTransactionId,
        creditTransactionId: link.creditTransactionId,
        kind: link.kind,
        linkedAt: link.linkedAt.toISOString(),
      })),
    },
    financialDataAccess: financialDataAccess.map((access) => ({
      householdId: access.householdId,
      kind: access.kind,
      accessedAt: access.accessedAt.toISOString(),
    })),
    pushSubscriptions: pushSubscriptions.map((subscription) => ({
      pushService: subscription.pushService,
      createdAt: subscription.createdAt.toISOString(),
    })),
    aiSettings: aiSettings.map((row) => ({
      householdId: row.householdId,
      monthlyFamily: row.monthlyFamily,
      onDemandFamily: row.onDemandFamily,
      categorySuggestionFamily: row.categorySuggestionFamily,
      hasKey: row.hasKey,
      updatedAt: row.updatedAt.toISOString(),
    })),
    connectedApps: connectedApps.map((connection) => ({
      app: connection.appName,
      householdId: connection.householdId,
      scopes: connection.scopes,
      authorizedAt: connection.authorizedAt.toISOString(),
    })),
  };
}
