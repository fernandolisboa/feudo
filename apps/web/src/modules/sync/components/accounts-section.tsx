import Link from "next/link";
import { Landmark } from "lucide-react";

import { Button } from "@/ui/button";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { Announcements } from "@/ui/toast";

import type { AccountsSectionProps } from "../page-props";
import { AccountsTable } from "./accounts-table";
import { ConnectionsPanel } from "./connections-panel";
import { RepeatedAccountNotices } from "./repeated-account-notices";
import { SeparateAnswers } from "./separate-answers";
import { ManualSyncControl } from "./manual-sync-control";
import { SyncNotices } from "./sync-notices";
import { t } from "../strings";

function accountsHeadline(count: number): string {
  const { none, one, many } = t.accounts.headline;
  if (count === 0) return none;
  return count === 1 ? one : interpolate(many, "{count}", String(count));
}

export function AccountsSection({
  householdId,
  domesticAccounts,
  foreignAccounts,
  members,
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
  repeatedPairs,
  separateAnswers,
}: AccountsSectionProps) {
  const householdAccounts = [...domesticAccounts, ...foreignAccounts];
  return (
    <Announcements key={householdId}>
      <PageHeader
        overline={t.accounts.overline}
        title={accountsHeadline(householdAccounts.length)}
        actions={
          hasCredentials ? undefined : (
            <Button render={<Link href={ROUTES.connectBank} />}>
              <Landmark className="size-4" />
              {t.accounts.connectAction}
            </Button>
          )
        }
      />

      <section>
        {householdAccounts.length > 0 ? (
          <>
            <RepeatedAccountNotices householdId={householdId} pairs={repeatedPairs} />
            <SyncNotices accounts={householdAccounts} now={now} />
            <ManualSyncControl
              householdId={householdId}
              remaining={manualSyncQuota.remaining}
              limit={manualSyncQuota.limit}
              hasFailures={householdAccounts.some((account) => account.lastSyncError !== null)}
            />
          </>
        ) : (
          <p className="font-heading text-sm">{t.accounts.empty}</p>
        )}
        {domesticAccounts.length > 0 ? (
          <AccountsTable
            accounts={domesticAccounts}
            members={members}
            viewerUserId={viewerUserId}
            timeZone={timeZone}
            now={now}
            analysisStart={analysisStart}
          />
        ) : null}
      </section>

      {foreignAccounts.length > 0 ? (
        <section className="mt-8">
          <SectionHeader title={t.accounts.foreignSectionTitle} />
          <p className="text-muted-foreground mb-3 text-sm">{t.accounts.foreignNote}</p>
          <AccountsTable
            accounts={foreignAccounts}
            members={members}
            viewerUserId={viewerUserId}
            timeZone={timeZone}
            now={now}
            analysisStart={analysisStart}
          />
        </section>
      ) : null}

      <SeparateAnswers householdId={householdId} pairs={separateAnswers} />

      <section className="mt-8">
        <SectionHeader title={t.connections.sectionTitle} />
        <ConnectionsPanel
          householdId={householdId}
          viewerId={viewerUserId}
          connections={connections}
          ownedAccounts={ownedAccounts}
          ownHouseholds={ownHouseholds}
          hasCredentials={hasCredentials}
          credentialsSavedAt={credentialsSavedAt}
          timeZone={timeZone}
        />
      </section>
    </Announcements>
  );
}
