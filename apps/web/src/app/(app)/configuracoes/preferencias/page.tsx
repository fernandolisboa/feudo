import { Suspense } from "react";

import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { Skeleton } from "@/ui/skeleton";
import {
  AnalysisStartForm,
  getAnalysisStartProps,
  PeopleErrorBoundary,
  requireHouseholdSession,
  t as householdsT,
  type HouseholdSession,
} from "@/modules/households";
import {
  getPushNotificationsSectionProps,
  PushNotificationsSection,
} from "@/modules/notifications";
import { getTourState, t as shellT, TourPreferencesForm, pageMetadata } from "@/modules/shell";
import {
  LayoutSelectForm,
  resolveShellLayout,
  resolveTheme,
  t,
  ThemeSelectForm,
} from "@/modules/theme";

export const metadata = pageMetadata("preferences");

async function AnalysisStartContent({ session }: { session: HouseholdSession }) {
  const analysisStart = await getAnalysisStartProps(session);
  return <AnalysisStartForm {...analysisStart} />;
}

export default async function PreferencesPage() {
  const session = await requireHouseholdSession();
  const tourState = await getTourState(session);
  const pushNotifications = getPushNotificationsSectionProps(session);

  return (
    <>
      <PageHeader overline={shellT.nav.settings} title={t.preferences.title} />
      <div className="flex flex-col gap-6 md:flex-row md:flex-wrap md:gap-10">
        <ThemeSelectForm currentTheme={resolveTheme(session.theme)} />
        <LayoutSelectForm currentLayout={resolveShellLayout(session.layout)} />
      </div>
      <TourPreferencesForm autoStart={tourState.autoStart} />
      {pushNotifications ? <PushNotificationsSection {...pushNotifications} /> : null}
      <section className="mt-8">
        <SectionHeader title={householdsT.casa.analysisStart.sectionTitle} />
        <PeopleErrorBoundary>
          <Suspense fallback={<Skeleton className="h-10 w-full max-w-prose" />}>
            <AnalysisStartContent session={session} />
          </Suspense>
        </PeopleErrorBoundary>
      </section>
    </>
  );
}
