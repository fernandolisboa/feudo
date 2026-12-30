import { MEU_PLUGGY_GUIDE_HREF } from "@/modules/guide";
import { requireHouseholdSession } from "@/modules/households";
import { ConnectBankErrorBoundary, ConnectBankWizard } from "@/modules/sync";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("connectBank");

export default async function ConnectBankPage() {
  const session = await requireHouseholdSession();

  return (
    <div className="max-w-2xl">
      <ConnectBankErrorBoundary>
        <ConnectBankWizard
          key={`${session.userId}:${session.householdId}`}
          householdId={session.householdId}
          viewerId={session.userId}
          guideHref={MEU_PLUGGY_GUIDE_HREF}
        />
      </ConnectBankErrorBoundary>
    </div>
  );
}
