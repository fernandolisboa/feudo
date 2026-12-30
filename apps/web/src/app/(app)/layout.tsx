import { Suspense, type ReactNode } from "react";

import {
  DeletedHouseholdsSlot,
  getHouseholdSwitcherProps,
  HouseholdChangeWatcher,
  HouseholdSwitcherSelect,
  requireHouseholdSession,
} from "@/modules/households";
import {
  AppErrorBoundary,
  AppShell,
  getOfflineNoticeProps,
  getTourState,
  readSidebarCollapsed,
} from "@/modules/shell";
import { resolveShellLayout } from "@/modules/theme";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireHouseholdSession();
  const { userId, name, email, layout, householdId } = session;

  const shell = resolveShellLayout(layout);
  const sidebarCollapsed = shell === "sidebar" ? await readSidebarCollapsed() : false;
  const [switcherProps, tourState, offline] = await Promise.all([
    getHouseholdSwitcherProps(householdId),
    getTourState(session),
    getOfflineNoticeProps(session, new Date()),
  ]);
  const currentName = switcherProps?.households.find(({ id }) => id === householdId)?.name;
  const householdSwitcher = switcherProps ? <HouseholdSwitcherSelect {...switcherProps} /> : null;

  return (
    <AppShell
      shell={shell}
      sidebarCollapsed={sidebarCollapsed}
      userName={name}
      userEmail={email}
      householdSwitcher={householdSwitcher}
      tourState={tourState}
      offline={offline}
    >
      <HouseholdChangeWatcher householdId={householdId} userId={userId} />
      {currentName === undefined ? null : (
        <Suspense fallback={null}>
          <DeletedHouseholdsSlot session={session} currentName={currentName} />
        </Suspense>
      )}
      {/* Neither switching household nor another person signing in changes the URL, so the key is
          what clears a failed page, an open dialog and what was typed. */}
      <AppErrorBoundary key={`${userId}:${householdId}`}>{children}</AppErrorBoundary>
    </AppShell>
  );
}
