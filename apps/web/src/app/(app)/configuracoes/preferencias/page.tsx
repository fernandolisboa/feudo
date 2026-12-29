import { PageHeader } from "@/ui/page-header";
import { requireHouseholdSession } from "@/modules/households";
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
    </>
  );
}
