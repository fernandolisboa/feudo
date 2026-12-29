import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { Skeleton } from "@/ui/skeleton";
import {
  AnalysisStartForm,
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

  return (
    <>
      <section>
        <SectionHeader
          title={t.casa.membersSectionTitle}
          actions={canManage ? <InviteMemberDialog /> : undefined}
        />
        <MembersTable
          members={members}
          currentUserId={session.userId}
          viewerRole={viewerRole}
          timeZone={timeZone}
        />
      </section>
      <section className="mt-8">
        <SectionHeader title={t.casa.analysisStart.sectionTitle} />
        <AnalysisStartForm
          analysisStart={people.analysisStart}
          todayIso={people.todayIso}
          canManage={canManage}
        />
      </section>
      {canManage ? (
        <section className="mt-8">
          <SectionHeader title={t.casa.pendingInvitesSectionTitle} />
          <PendingInvitationsTable invitations={invitations} timeZone={timeZone} />
        </section>
      ) : null}
    </>
  );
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
    </>
  );
}
