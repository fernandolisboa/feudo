import { Suspense } from "react";

import { PageSkeleton } from "@/ui/page-skeleton";
import { BanksErrorBoundary, CriteriaView, getCriteriaPageProps } from "@/modules/banking-intel";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("criteria");

async function CriteriaContent({ session }: { session: HouseholdSession }) {
  const props = await getCriteriaPageProps(session);
  return <CriteriaView {...props} />;
}

export default async function CriteriaPage() {
  const session = await requireHouseholdSession();

  return (
    <BanksErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        <CriteriaContent session={session} />
      </Suspense>
    </BanksErrorBoundary>
  );
}
