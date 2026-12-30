import { formatShortDateTime } from "@/lib/format-date";
import { interpolate, interpolateAll } from "@/lib/interpolate";

import type { HouseholdSummary } from "@/modules/households";

import { copyKind } from "../copy-kind";
import type { ConnectionSummary, HeldOutAccount, OwnedAccount } from "../repository";
import { AddConnectionDialog } from "./add-connection-dialog";
import { CountHeldAccountButton } from "./count-held-account-button";
import { DeleteConnectionDialog } from "./delete-connection-dialog";
import { MoveAccountDialog } from "./move-account-dialog";
import { RemoveCredentialsDialog } from "./remove-credentials-dialog";
import { RenameConnectionDialog } from "./rename-connection-dialog";
import { ReplaceItemDialog } from "./replace-item-dialog";
import { parseSyncFailure } from "../sync-status";
import { t } from "../strings";

export function ConnectionsPanel({
  householdId,
  viewerId,
  connections,
  ownedAccounts,
  ownHouseholds,
  hasCredentials,
  credentialsSavedAt,
  timeZone,
}: {
  householdId: string;
  viewerId: string;
  connections: ConnectionSummary[];
  ownedAccounts: OwnedAccount[];
  ownHouseholds: HouseholdSummary[];
  hasCredentials: boolean;
  credentialsSavedAt: Date | null;
  timeZone: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">{t.connections.intro}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {hasCredentials && credentialsSavedAt
            ? interpolate(
                t.connections.credentialsSaved,
                "{date}",
                formatShortDateTime(credentialsSavedAt, timeZone),
              )
            : t.connections.noCredentials}
        </p>
        {hasCredentials ? (
          <div className="flex flex-wrap items-center gap-2">
            <AddConnectionDialog key={householdId} householdId={householdId} viewerId={viewerId} />
            <RemoveCredentialsDialog viewerId={viewerId} />
          </div>
        ) : null}
      </div>
      {!hasCredentials && connections.length > 0 ? (
        <p className="text-destructive text-sm">{t.connections.syncStopped}</p>
      ) : null}
      {connections.length === 0 ? (
        <p className="font-heading text-sm">{t.connections.empty}</p>
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {connections.map((connection) => (
            <li
              key={connection.id}
              className="flex min-h-[var(--density-row)] flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="flex min-w-0 flex-col wrap-anywhere">
                <span className="font-medium">{connection.institutionName}</span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {accountsCountText(connection.accountsCount)}
                  {" · "}
                  {connection.lastSyncedAt
                    ? interpolate(
                        t.connections.syncedAt,
                        "{date}",
                        formatShortDateTime(connection.lastSyncedAt, timeZone),
                      )
                    : t.connections.neverSynced}
                </span>
                <ConnectionFailure lastSyncError={connection.lastSyncError} />
                <ConnectionAccounts
                  accounts={ownedAccounts.filter(
                    (account) => account.connectionId === connection.id,
                  )}
                  ownHouseholds={ownHouseholds}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <RenameConnectionDialog
                  connectionId={connection.id}
                  institutionName={connection.institutionName}
                />
                {hasCredentials ? (
                  <ReplaceItemDialog
                    connectionId={connection.id}
                    institutionName={connection.institutionName}
                    householdName={connection.defaultHouseholdName}
                  />
                ) : null}
                <DeleteConnectionDialog
                  connectionId={connection.id}
                  institutionName={connection.institutionName}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function accountsCountText(count: number): string {
  return count === 1
    ? t.connections.accountsCountOne
    : interpolate(t.connections.accountsCount, "{count}", String(count));
}

function heldOutText({ householdName, sameAs }: HeldOutAccount): string {
  const { accountHeldOut } = t.connections;
  return interpolateAll(sameAs ? accountHeldOut[copyKind(sameAs)] : accountHeldOut.unknown, {
    household: householdName,
    person: sameAs?.personName ?? "",
    institution: sameAs?.institutionName ?? "",
  });
}

function ConnectionAccounts({
  accounts,
  ownHouseholds,
}: {
  accounts: OwnedAccount[];
  ownHouseholds: HouseholdSummary[];
}) {
  if (accounts.length === 0) {
    return null;
  }
  return (
    <ul className="mt-1 flex flex-col">
      {accounts.map((account) => {
        const destinations = ownHouseholds.filter(
          (household) =>
            household.id !== account.householdId && household.id !== account.heldOut?.householdId,
        );
        return (
          <li key={account.id} className="flex flex-wrap items-center gap-x-2 text-xs">
            <span>{account.name}</span>
            {account.householdName ? (
              <span className="text-muted-foreground">
                {interpolate(
                  t.connections.accountInHousehold,
                  "{household}",
                  account.householdName,
                )}
              </span>
            ) : (
              <span className="text-warning">
                {account.heldOut ? heldOutText(account.heldOut) : t.connections.accountUnassigned}
              </span>
            )}
            {account.heldOut ? (
              <CountHeldAccountButton accountId={account.id} accountName={account.name} />
            ) : null}
            {destinations.length > 0 ? (
              <MoveAccountDialog
                accountId={account.id}
                accountName={account.name}
                destinations={destinations}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ConnectionFailure({ lastSyncError }: { lastSyncError: string | null }) {
  const failure = parseSyncFailure(lastSyncError);
  if (failure === null) {
    return null;
  }
  return (
    <span className="text-destructive text-xs">
      {interpolate(t.connections.syncFailedBecause, "{cause}", t.syncNotices.causes[failure])}
    </span>
  );
}
