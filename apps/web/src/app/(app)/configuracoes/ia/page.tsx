import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import {
  AiSettingsErrorBoundary,
  AiSettingsSection,
  AiSettingsSkeleton,
  getAiSettingsSectionProps,
  t,
} from "@/modules/analysis";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import { t as shellT, pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("ai");

async function AiSettingsContent({ session }: { session: HouseholdSession }) {
  const aiSettings = await getAiSettingsSectionProps(session);
  return <AiSettingsSection {...aiSettings} />;
}

export default async function AiSettingsPage() {
  const session = await requireHouseholdSession();

  return (
    <>
      <PageHeader overline={shellT.nav.settings} title={t.aiSettings.pageTitle} />
      <section>
        <SectionHeader title={t.aiSettings.sectionTitle} />
        <AiSettingsErrorBoundary>
          <Suspense fallback={<AiSettingsSkeleton />}>
            <AiSettingsContent session={session} />
          </Suspense>
        </AiSettingsErrorBoundary>
      </section>
    </>
  );
}
