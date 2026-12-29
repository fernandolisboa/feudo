import { Suspense } from "react";

import { PageSkeleton } from "@/ui/page-skeleton";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import { AccountsErrorBoundary, AccountsSection, getAccountsSectionProps } from "@/modules/sync";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("accounts");

// "Sincronizar agora" and adding a connection run inside this page's function;
// sync's MANUAL_SYNC_BUDGET_MS mirrors it (page.test.ts pins the two together).
export const maxDuration = 120;

async function AccountsSectionContent({ session }: { session: HouseholdSession }) {
  const props = await getAccountsSectionProps(session);
  return <AccountsSection {...props} />;
}

export default async function AccountsPage() {
  const session = await requireHouseholdSession();

  return (
    <AccountsErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        <AccountsSectionContent session={session} />
      </Suspense>
    </AccountsErrorBoundary>
  );
}
