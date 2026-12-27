import type { ReactNode } from "react";

import { SectionTabs } from "@/modules/shell";

export default function NossoBancoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SectionTabs section="choice" />
      {children}
    </>
  );
}
