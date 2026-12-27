import Link from "next/link";
import { Landmark } from "lucide-react";

import { Button } from "@/ui/button";
import { SectionHeader } from "@/ui/section-header";

import type { AccountsSectionProps } from "../page-props";
import { AccountsTable } from "./accounts-table";
import { ConnectionsPanel } from "./connections-panel";
import { ManualSyncControl } from "./manual-sync-control";
import { SyncNotices } from "./sync-notices";
import { t } from "../strings";

export function AccountsSection({
  domesticAccounts,
  foreignAccounts,
  connections,
  ownedAccounts,
  ownHouseholds,
  hasCredentials,
  credentialsSavedAt,
  viewerUserId,
  timeZone,
  now,
  analysisStart,
  manualSyncQuota,
}: AccountsSectionProps) {
  const householdAccounts = [...domesticAccounts, ...foreignAccounts];
  return (
    <>
      <section>
        <SectionHeader
          title={t.accounts.sectionTitle}
          actions={
            hasCredentials ? undefined : (
              <Button render={<Link href="/conectar-banco" />}>
                <Landmark className="size-4" />
                {t.accounts.connectAction}
              </Button>
            )
          }
        />
        {householdAccounts.length > 0 ? (
          <>
            <SyncNotices accounts={householdAccounts} now={now} />
            <ManualSyncControl
              remaining={manualSyncQuota.remaining}
              limit={manualSyncQuota.limit}
              hasFailures={householdAccounts.some((account) => account.lastSyncError !== null)}
            />
          </>
        ) : null}
        {domesticAccounts.length === 0 ? (
          <p className="font-heading text-sm">{t.accounts.empty}</p>
        ) : (
          <AccountsTable
            accounts={domesticAccounts}
            viewerUserId={viewerUserId}
            timeZone={timeZone}
            now={now}
            analysisStart={analysisStart}
          />
        )}
      </section>

      {foreignAccounts.length > 0 ? (
        <section className="mt-8">
          <SectionHeader title={t.accounts.foreignSectionTitle} />
          <p className="text-muted-foreground mb-3 text-sm">{t.accounts.foreignNote}</p>
          <AccountsTable
            accounts={foreignAccounts}
            viewerUserId={viewerUserId}
            timeZone={timeZone}
            now={now}
            analysisStart={analysisStart}
          />
        </section>
      ) : null}

      <section className="mt-8">
        <SectionHeader title={t.connections.sectionTitle} />
        <ConnectionsPanel
          connections={connections}
          ownedAccounts={ownedAccounts}
          ownHouseholds={ownHouseholds}
          hasCredentials={hasCredentials}
          credentialsSavedAt={credentialsSavedAt}
          timeZone={timeZone}
        />
      </section>
    </>
  );
}
