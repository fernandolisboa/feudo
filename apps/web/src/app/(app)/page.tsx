import { Suspense } from "react";
import { redirect } from "next/navigation";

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

// "Pedir a análise da IA" runs inside this page's function; analysis'
// ON_DEMAND_BUDGET_MS mirrors it (page.test.ts pins the two together).
export const maxDuration = 120;

// The overview lived here; old links keep working.
const OVERVIEW_PARAMS = ["mes", "aba"] as const;

type SearchParams = Record<string, string | string[] | undefined>;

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

function overviewRedirect(params: SearchParams): string | null {
  if (OVERVIEW_PARAMS.every((name) => params[name] === undefined)) return null;
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([name, value]) =>
      [value].flat().flatMap((entry) => (entry === undefined ? [] : [[name, entry]])),
    ),
  );
  return `/visao-geral?${query.toString()}`;
}

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireHouseholdSession();
  const target = overviewRedirect(await searchParams);
  if (target !== null) redirect(target);

  return (
    <BankChoiceErrorBoundary>
      <Suspense fallback={<BankChoiceSkeleton />}>
        <BankChoiceContent session={session} />
      </Suspense>
    </BankChoiceErrorBoundary>
  );
}
