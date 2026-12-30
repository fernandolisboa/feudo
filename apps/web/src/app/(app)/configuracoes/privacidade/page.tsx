import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { Skeleton } from "@/ui/skeleton";
import { ROUTES } from "@/lib/routes";
import {
  RecentAccessErrorBoundary,
  RecentAccessTable,
  getRecentAccessPageProps,
  t as auditT,
} from "@/modules/audit";
import {
  DeleteHouseholdSection,
  getHouseholdDeletionNotices,
  getHouseholdDeletionProps,
  getPendingHouseholdDeletions,
  HouseholdDeletionNotices,
  PendingHouseholdDeletions,
  requireHouseholdSession,
  t as householdsT,
  type HouseholdSession,
} from "@/modules/households";
import {
  ArcaConnectionSection,
  ArcaSummarySection,
  DeleteAccountSection,
  ExportDataSection,
  getArcaConnectionView,
  getDeleteAccountSectionProps,
  PrivacySectionErrorBoundary,
  t,
} from "@/modules/privacy";
import { t as shellT, pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("privacy");

async function HouseholdDeletionNoticesContent({ session }: { session: HouseholdSession }) {
  const notices = await getHouseholdDeletionNotices(session);
  if (notices.length === 0) {
    return null;
  }
  return (
    <div className="mb-8">
      <HouseholdDeletionNotices notices={notices} />
    </div>
  );
}

async function PendingHouseholdDeletionsContent({ session }: { session: HouseholdSession }) {
  const households = await getPendingHouseholdDeletions(session);
  if (households.length === 0) {
    return null;
  }
  return (
    <section className="mb-8">
      <SectionHeader title={householdsT.casa.pendingDeletion.title} />
      <PendingHouseholdDeletions households={households} />
    </section>
  );
}

async function RecentAccessContent({ session }: { session: HouseholdSession }) {
  const recentAccess = await getRecentAccessPageProps(session);
  return <RecentAccessTable entries={recentAccess} />;
}

async function ArcaConnectionContent({ session }: { session: HouseholdSession }) {
  const connection = await getArcaConnectionView(session);
  return <ArcaConnectionSection connection={connection} />;
}

async function DeleteHouseholdContent({ session }: { session: HouseholdSession }) {
  const deletion = await getHouseholdDeletionProps(session);
  if (deletion === null) {
    return null;
  }
  return (
    <section className="mt-8">
      <SectionHeader title={householdsT.casa.deleteHousehold.sectionTitle} />
      <DeleteHouseholdSection {...deletion} />
    </section>
  );
}

async function DeleteAccountContent({ session }: { session: HouseholdSession }) {
  const props = await getDeleteAccountSectionProps(session);
  return <DeleteAccountSection {...props} />;
}

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ exportacao?: string; resumo?: string }>;
}) {
  const session = await requireHouseholdSession();
  const { exportacao, resumo } = await searchParams;

  return (
    <>
      <PageHeader overline={shellT.nav.settings} title={t.page.title} />

      <PrivacySectionErrorBoundary className="mb-8">
        <Suspense fallback={null}>
          <HouseholdDeletionNoticesContent session={session} />
        </Suspense>
      </PrivacySectionErrorBoundary>

      <PrivacySectionErrorBoundary className="mb-8">
        <Suspense fallback={null}>
          <PendingHouseholdDeletionsContent session={session} />
        </Suspense>
      </PrivacySectionErrorBoundary>

      <section>
        <SectionHeader title={auditT.recentAccess.sectionTitle} />
        <RecentAccessErrorBoundary>
          <Suspense fallback={null}>
            <RecentAccessContent session={session} />
          </Suspense>
        </RecentAccessErrorBoundary>
      </section>

      <section className="mt-8">
        <SectionHeader title={t.exportData.sectionTitle} />
        <ExportDataSection limitReached={exportacao === "limite"} from={ROUTES.privacy} />
      </section>

      <section className="mt-8">
        <SectionHeader title={t.arcaSummary.sectionTitle} />
        <ArcaSummarySection limitReached={resumo === "limite"} />
      </section>

      <section className="mt-8">
        <SectionHeader title={t.arcaConnection.sectionTitle} />
        <PrivacySectionErrorBoundary>
          <Suspense fallback={<Skeleton className="h-24 w-full max-w-prose" />}>
            <ArcaConnectionContent session={session} />
          </Suspense>
        </PrivacySectionErrorBoundary>
      </section>

      <PrivacySectionErrorBoundary>
        <Suspense fallback={null}>
          <DeleteHouseholdContent session={session} />
        </Suspense>
      </PrivacySectionErrorBoundary>

      <section className="mt-8">
        <SectionHeader title={t.deleteAccount.sectionTitle} />
        <PrivacySectionErrorBoundary>
          <Suspense fallback={<Skeleton className="h-24 w-full max-w-prose" />}>
            <DeleteAccountContent session={session} />
          </Suspense>
        </PrivacySectionErrorBoundary>
      </section>
    </>
  );
}
