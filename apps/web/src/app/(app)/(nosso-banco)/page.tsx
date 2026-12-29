import { Suspense } from "react";

import {
  BankChoiceErrorBoundary,
  BankChoicePending,
  BankChoicePendingErrorBoundary,
  BankChoiceSkeleton,
  BankChoiceView,
  getBankChoicePageProps,
  getBankChoicePendingProps,
} from "@/modules/analysis";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import { Skeleton } from "@/ui/skeleton";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("indication");

// "Pedir a análise da IA" runs inside this page's function; analysis'
// ON_DEMAND_BUDGET_MS mirrors it (page.test.ts pins the two together).
export const maxDuration = 120;

async function PendingContent({
  session,
  unrecognizedNotice,
}: {
  session: HouseholdSession;
  unrecognizedNotice: string | null;
}) {
  const props = await getBankChoicePendingProps(session, unrecognizedNotice);
  return <BankChoicePending {...props} />;
}

async function BankChoiceContent({ session }: { session: HouseholdSession }) {
  const { unrecognizedNotice, ...props } = await getBankChoicePageProps(session);
  return (
    <BankChoiceView
      {...props}
      pending={
        <BankChoicePendingErrorBoundary>
          <Suspense fallback={<Skeleton className="h-24 w-full" />}>
            <PendingContent session={session} unrecognizedNotice={unrecognizedNotice} />
          </Suspense>
        </BankChoicePendingErrorBoundary>
      }
    />
  );
}

export default async function Home() {
  const session = await requireHouseholdSession();

  return (
    <BankChoiceErrorBoundary>
      <Suspense fallback={<BankChoiceSkeleton />}>
        <BankChoiceContent session={session} />
      </Suspense>
    </BankChoiceErrorBoundary>
  );
}
