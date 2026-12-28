import { Suspense, type ReactNode } from "react";

import { requestNow } from "@/lib/request-now";
import { ROUTES } from "@/lib/routes";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import { countLinkSuggestions, countUncategorizedTransactions } from "@/modules/ledger";
import { SectionTabs } from "@/modules/shell";

async function PendingCount({
  read,
}: {
  read: (session: HouseholdSession, now: Date) => Promise<number>;
}) {
  const session = await requireHouseholdSession();
  let count: number;
  try {
    count = await read(session, requestNow());
  } catch {
    return null;
  }
  return count > 0 ? ` (${String(count)})` : null;
}

export default function TransactionsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SectionTabs
        section="transactions"
        suffixes={{
          [ROUTES.categorize]: (
            <Suspense fallback={null}>
              <PendingCount read={countUncategorizedTransactions} />
            </Suspense>
          ),
          [ROUTES.links]: (
            <Suspense fallback={null}>
              <PendingCount read={countLinkSuggestions} />
            </Suspense>
          ),
        }}
      />
      {children}
    </>
  );
}
