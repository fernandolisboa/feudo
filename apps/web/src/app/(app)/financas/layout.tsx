import type { ReactNode } from "react";

import { SectionTabs } from "@/modules/shell";

export default function FinancesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SectionTabs section="finances" />
      {children}
    </>
  );
}
