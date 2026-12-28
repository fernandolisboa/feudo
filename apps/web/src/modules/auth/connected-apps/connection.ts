import { and, eq, exists, gt, inArray, isNull, lt, lte, not, or } from "drizzle-orm";

import { getDb, type Database, type DatabaseOrTransaction } from "@/platform/db/client";
import { errorName } from "@/lib/error-name";
import {
  member,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  organization,
  user,
} from "../schema";
import type { CurrentSession } from "../session";
import { connectedApps, findConnectedApp, isConnectedAppScope } from "./clients";
import type { ConnectedAppScope } from "./clients";
import { hashConnectedAppToken } from "./tokens";

export const CONNECTION_LIFETIME_DAYS = 365;
const UNUSABLE_CONNECTION_GRACE_DAYS = 1;
const SPENT_REFRESH_TOKEN_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACCESS_TOKEN_PATTERN = /^[A-Za-z]{32}$/;

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

function knownScopes(scopes: readonly string[]): ConnectedAppScope[] {
  return scopes.filter(isConnectedAppScope);
}

function liveConnectionConditions(now: Date) {
  return [
    gt(oauthConsent.createdAt, daysBefore(now, CONNECTION_LIFETIME_DAYS)),
    isNull(user.deletionRequestedAt),
    isNull(organization.deletionRequestedAt),
  ];
}

export type ConnectionKey = { clientId: string; userId: string; householdId: string };

export async function findLiveConsentScopes(
  db: Database,
  key: ConnectionKey,
  now: Date,
): Promise<readonly string[] | null> {
  const [row] = await db
    .select({ scopes: oauthConsent.scopes })
    .from(oauthConsent)
    .innerJoin(
      member,
      and(
        eq(member.userId, oauthConsent.userId),
        eq(member.organizationId, oauthConsent.referenceId),
      ),
    )
    .innerJoin(user, eq(user.id, oauthConsent.userId))
    .innerJoin(organization, eq(organization.id, oauthConsent.referenceId))
    .where(
      and(
        eq(oauthConsent.clientId, key.clientId),
        eq(oauthConsent.userId, key.userId),
        eq(oauthConsent.referenceId, key.householdId),
        ...liveConnectionConditions(now),
      ),
    );
  return row?.scopes ?? null;
}

export type AppAccess = {
  session: CurrentSession & { householdId: string };
  scopes: ConnectedAppScope[];
  connectedAt: Date;
};

export async function resolveAppAccess(
  db: Database,
  token: string,
  now: Date,
): Promise<AppAccess | null> {
  if (!ACCESS_TOKEN_PATTERN.test(token)) {
    return null;
  }
  const [row] = await db
    .select({
      clientId: oauthAccessToken.clientId,
      tokenScopes: oauthAccessToken.scopes,
      consentScopes: oauthConsent.scopes,
      connectedAt: oauthConsent.createdAt,
      householdId: oauthConsent.referenceId,
      userId: user.id,
      name: user.name,
      email: user.email,
      theme: user.theme,
      layout: user.layout,
      termsVersion: user.termsVersion,
    })
    .from(oauthAccessToken)
    .innerJoin(
      oauthConsent,
      and(
        eq(oauthConsent.clientId, oauthAccessToken.clientId),
        eq(oauthConsent.userId, oauthAccessToken.userId),
        eq(oauthConsent.referenceId, oauthAccessToken.referenceId),
      ),
    )
    .innerJoin(
      member,
      and(
        eq(member.userId, oauthConsent.userId),
        eq(member.organizationId, oauthConsent.referenceId),
      ),
    )
    .innerJoin(user, eq(user.id, oauthConsent.userId))
    .innerJoin(organization, eq(organization.id, oauthConsent.referenceId))
    .where(
      and(
        eq(oauthAccessToken.token, hashConnectedAppToken(token)),
        gt(oauthAccessToken.expiresAt, now),
        isNull(oauthAccessToken.revoked),
        ...liveConnectionConditions(now),
      ),
    );
  if (!row || !findConnectedApp(row.clientId)) {
    return null;
  }
  return {
    // There is no browser session behind a bearer token. The household comes
    // from the consent, never from the request, and the joins above proved
    // the membership and both deletion states that getCurrentSession checks.
    session: {
      userId: row.userId,
      name: row.name,
      email: row.email,
      householdId: row.householdId,
      theme: row.theme,
      layout: row.layout,
      termsVersion: row.termsVersion,
    },
    scopes: knownScopes(row.tokenScopes.filter((scope) => row.consentScopes.includes(scope))),
    connectedAt: row.connectedAt,
  };
}

export type AppConnection = {
  clientId: string;
  appName: string;
  householdId: string;
  householdName: string;
  scopes: ConnectedAppScope[];
  connectedAt: Date;
  expiresAt: Date;
};

function usableRefreshToken(db: DatabaseOrTransaction, now: Date) {
  return exists(
    db
      .select({ id: oauthRefreshToken.id })
      .from(oauthRefreshToken)
      .where(
        and(
          eq(oauthRefreshToken.clientId, oauthConsent.clientId),
          eq(oauthRefreshToken.userId, oauthConsent.userId),
          eq(oauthRefreshToken.referenceId, oauthConsent.referenceId),
          isNull(oauthRefreshToken.revoked),
          gt(oauthRefreshToken.expiresAt, now),
        ),
      ),
  );
}

export async function getAppConnection(
  db: Database,
  session: Pick<CurrentSession, "userId">,
  clientId: string | undefined = connectedApps()[0]?.clientId,
): Promise<AppConnection | null> {
  const app = clientId === undefined ? undefined : findConnectedApp(clientId);
  if (!app) {
    return null;
  }
  const now = new Date();
  const [row] = await db
    .select({
      householdId: oauthConsent.referenceId,
      householdName: organization.name,
      scopes: oauthConsent.scopes,
      connectedAt: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .innerJoin(
      member,
      and(
        eq(member.userId, oauthConsent.userId),
        eq(member.organizationId, oauthConsent.referenceId),
      ),
    )
    .innerJoin(user, eq(user.id, oauthConsent.userId))
    .innerJoin(organization, eq(organization.id, oauthConsent.referenceId))
    .where(
      and(
        eq(oauthConsent.clientId, app.clientId),
        eq(oauthConsent.userId, session.userId),
        usableRefreshToken(db, now),
        ...liveConnectionConditions(now),
      ),
    );
  if (!row) {
    return null;
  }
  return {
    clientId: app.clientId,
    appName: app.name,
    householdId: row.householdId,
    householdName: row.householdName,
    scopes: knownScopes(row.scopes),
    connectedAt: row.connectedAt,
    expiresAt: new Date(row.connectedAt.getTime() + CONNECTION_LIFETIME_DAYS * DAY_MS),
  };
}

export async function disconnectApp(
  db: DatabaseOrTransaction,
  session: Pick<CurrentSession, "userId">,
): Promise<void> {
  await endAppConnectionsForUser(db, session.userId);
}

export async function endAppConnectionsForUser(
  tx: DatabaseOrTransaction,
  userId: string,
): Promise<void> {
  await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId));
}

export async function endAppConnectionsForHousehold(
  tx: DatabaseOrTransaction,
  householdId: string,
): Promise<void> {
  await tx.delete(oauthConsent).where(eq(oauthConsent.referenceId, householdId));
}

export type AppConnectionExport = {
  appName: string;
  householdId: string;
  scopes: string[];
  authorizedAt: Date;
};

export async function listAppConnectionsForExport(
  session: Pick<CurrentSession, "userId">,
): Promise<AppConnectionExport[]> {
  const rows = await getDb()
    .select({
      clientId: oauthConsent.clientId,
      householdId: oauthConsent.referenceId,
      scopes: oauthConsent.scopes,
      authorizedAt: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .where(eq(oauthConsent.userId, session.userId));
  return rows.map(({ clientId, ...row }) => ({
    appName: findConnectedApp(clientId)?.name ?? clientId,
    ...row,
  }));
}

export async function pruneAppConnections(db: Database, now: Date): Promise<number> {
  const consents = await db
    .delete(oauthConsent)
    .where(
      or(
        lte(oauthConsent.createdAt, daysBefore(now, CONNECTION_LIFETIME_DAYS)),
        and(
          lt(oauthConsent.createdAt, daysBefore(now, UNUSABLE_CONNECTION_GRACE_DAYS)),
          not(usableRefreshToken(db, now)),
        ),
      ),
    );
  const accessTokens = await db.delete(oauthAccessToken).where(lt(oauthAccessToken.expiresAt, now));
  const stillCarryingAccess = db
    .select({ id: oauthAccessToken.refreshId })
    .from(oauthAccessToken)
    .where(eq(oauthAccessToken.refreshId, oauthRefreshToken.id));
  const spentBefore = daysBefore(now, SPENT_REFRESH_TOKEN_RETENTION_DAYS);
  const refreshTokens = await db
    .delete(oauthRefreshToken)
    .where(
      and(
        lt(oauthRefreshToken.revoked, spentBefore),
        not(inArray(oauthRefreshToken.id, stillCarryingAccess)),
      ),
    );
  return (consents.rowCount ?? 0) + (accessTokens.rowCount ?? 0) + (refreshTokens.rowCount ?? 0);
}

export type AppConnectionPruneStep = { deleted: number } | { error: string };

export async function runAppConnectionPruneStep(
  db: Database,
  now: Date,
): Promise<AppConnectionPruneStep> {
  try {
    return { deleted: await pruneAppConnections(db, now) };
  } catch (error) {
    return { error: errorName(error) };
  }
}
