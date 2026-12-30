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
  const { name, email, layout, householdId } = session;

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
      <HouseholdChangeWatcher householdId={householdId} />
      {currentName === undefined ? null : (
        <Suspense fallback={null}>
          <DeletedHouseholdsSlot session={session} currentName={currentName} />
        </Suspense>
      )}
      {/* Switching household keeps the URL, so the key is what clears a failed page. */}
      <AppErrorBoundary key={householdId}>{children}</AppErrorBoundary>
    </AppShell>
  );
}
