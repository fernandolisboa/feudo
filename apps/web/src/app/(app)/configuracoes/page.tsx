import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { Skeleton } from "@/ui/skeleton";
import {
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
  const { householdId, householdName, restorableUntil } = people;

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
