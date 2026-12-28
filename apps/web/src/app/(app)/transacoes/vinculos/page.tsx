import { Suspense } from "react";

import { PageSkeleton } from "@/ui/page-skeleton";
import { requestNow } from "@/lib/request-now";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import {
  getLinkSuggestionsProps,
  TransactionLinksErrorBoundary,
  TransactionLinksView,
} from "@/modules/ledger";

async function TransactionLinksContent({ session }: { session: HouseholdSession }) {
  const props = await getLinkSuggestionsProps(session, requestNow());
  return <TransactionLinksView {...props} />;
}

export default async function TransactionLinksPage() {
  const session = await requireHouseholdSession();

  return (
    <TransactionLinksErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        <TransactionLinksContent session={session} />
      </Suspense>
    </TransactionLinksErrorBoundary>
  );
}
