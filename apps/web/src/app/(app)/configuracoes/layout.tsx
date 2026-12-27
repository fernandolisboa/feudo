import type { ReactNode } from "react";

import { SectionTabs } from "@/modules/shell";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SectionTabs section="settings" />
      {children}
    </>
  );
}
