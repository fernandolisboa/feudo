import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import {
  AnalysisStartForm,
  getPeoplePageProps,
  InviteMemberDialog,
  MembersTable,
  PendingInvitationsTable,
  requireHouseholdSession,
  t,
} from "@/modules/households";
import { t as shellT } from "@/modules/shell";

export default async function PeoplePage() {
  const session = await requireHouseholdSession();
  const people = await getPeoplePageProps(session);
  const { members, viewerRole, canManage, invitations, timeZone } = people;

  return (
    <>
      <PageHeader overline={shellT.nav.settings} title={t.casa.title} />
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
