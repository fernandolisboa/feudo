import { Suspense, type ReactNode } from "react";

import { requestNow } from "@/lib/request-now";
import { ROUTES } from "@/lib/routes";
import { requireHouseholdSession } from "@/modules/households";
import { PendingCount } from "@/modules/ledger";
import { SectionTabs } from "@/modules/shell";

// No loading.tsx in this section: with one, prefetching the menu link would
// render this layout and read the ledger for someone who never opened it.
export default async function TransactionsLayout({ children }: { children: ReactNode }) {
  const session = await requireHouseholdSession();
  const now = requestNow();

  return (
    <>
      <SectionTabs
        section="transactions"
        suffixes={{
          [ROUTES.categorize]: (
            <Suspense fallback={null}>
              <PendingCount of="uncategorized" session={session} now={now} />
            </Suspense>
          ),
          [ROUTES.links]: (
            <Suspense fallback={null}>
              <PendingCount of="links" session={session} now={now} />
            </Suspense>
          ),
        }}
      />
      {children}
    </>
  );
}
