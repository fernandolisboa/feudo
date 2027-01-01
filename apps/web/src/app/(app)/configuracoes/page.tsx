import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { Skeleton } from "@/ui/skeleton";
import {
  AnalysisStartForm,
  getAnalysisStartProps,
  getPeoplePageProps,
  InviteMemberDialog,
  MembersTable,
  PendingInvitationsTable,
  PeopleErrorBoundary,
  requireHouseholdSession,
  t,
  type HouseholdSession,
} from "@/modules/households";
import { t as shellT, pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("people");

async function PeopleContent({ session }: { session: HouseholdSession }) {
  const people = await getPeoplePageProps(session);
  const { members, viewerRole, canManage, invitations, timeZone } = people;
  const { householdId, householdName, restorableUntil, ownStarts, todayIso } = people;

  return (
    <>
      <section>
        <SectionHeader
          title={t.casa.membersSectionTitle}
          actions={
            canManage ? (
              <InviteMemberDialog householdId={householdId} householdName={householdName} />
            ) : undefined
          }
        />
        <MembersTable
          members={members}
          currentUserId={session.userId}
          viewerRole={viewerRole}
          timeZone={timeZone}
          household={{ id: householdId, name: householdName, restorableUntil }}
          ownStarts={ownStarts}
          todayIso={todayIso}
        />
      </section>
      {canManage ? (
        <section className="mt-8">
          <SectionHeader title={t.casa.pendingInvitesSectionTitle} />
          <PendingInvitationsTable
            householdId={householdId}
            invitations={invitations}
            timeZone={timeZone}
          />
        </section>
      ) : null}
    </>
  );
}

async function AnalysisStartContent({ session }: { session: HouseholdSession }) {
  const analysisStart = await getAnalysisStartProps(session);
  return <AnalysisStartForm {...analysisStart} />;
}

export default async function PeoplePage() {
  const session = await requireHouseholdSession();

  return (
    <>
      <PageHeader overline={shellT.nav.settings} title={t.casa.title} />
      <PeopleErrorBoundary>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <PeopleContent session={session} />
        </Suspense>
      </PeopleErrorBoundary>
      <section className="mt-8">
        <SectionHeader title={t.casa.analysisStart.sectionTitle} />
        <PeopleErrorBoundary>
          <Suspense fallback={<Skeleton className="h-10 w-full max-w-prose" />}>
            <AnalysisStartContent session={session} />
          </Suspense>
        </PeopleErrorBoundary>
      </section>
    </>
  );
}
