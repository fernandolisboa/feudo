import { cache, Suspense } from "react";

import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import {
  getOverviewPageProps,
  OverviewErrorBoundary,
  OverviewHeader,
  OverviewHeaderErrorBoundary,
  OverviewHeaderSkeleton,
  OverviewSkeleton,
  OverviewSummary,
  type OverviewSearchParams,
} from "@/modules/ledger";
import {
  getReserveNoticeBannerProps,
  ReserveNoticeBanner,
  ReserveNoticeBannerErrorBoundary,
} from "@/modules/reserve";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("overview");

// The header and the summary render from the same read; one call per request
// also keeps the access audit to a single row.
const readOverview = cache(getOverviewPageProps);

async function OverviewHeaderContent({
  session,
  searchParams,
}: {
  session: HouseholdSession;
  searchParams: OverviewSearchParams;
}) {
  const props = await readOverview(session, searchParams);
  return <OverviewHeader {...props} />;
}

async function OverviewSummaryContent({
  session,
  searchParams,
}: {
  session: HouseholdSession;
  searchParams: OverviewSearchParams;
}) {
  const props = await readOverview(session, searchParams);
  return <OverviewSummary {...props} />;
}

async function ReserveNoticeBannerContent({ session }: { session: HouseholdSession }) {
  const props = await getReserveNoticeBannerProps(session);
  return props ? <ReserveNoticeBanner {...props} /> : null;
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<OverviewSearchParams>;
}) {
  const session = await requireHouseholdSession();
  const params = await searchParams;

  return (
    <>
      <ReserveNoticeBannerErrorBoundary>
        <Suspense fallback={null}>
          <ReserveNoticeBannerContent session={session} />
        </Suspense>
      </ReserveNoticeBannerErrorBoundary>
      <OverviewHeaderErrorBoundary>
        <Suspense fallback={<OverviewHeaderSkeleton />}>
          <OverviewHeaderContent session={session} searchParams={params} />
        </Suspense>
      </OverviewHeaderErrorBoundary>
      <OverviewErrorBoundary>
        <Suspense fallback={<OverviewSkeleton />}>
          <OverviewSummaryContent session={session} searchParams={params} />
        </Suspense>
      </OverviewErrorBoundary>
    </>
  );
}
