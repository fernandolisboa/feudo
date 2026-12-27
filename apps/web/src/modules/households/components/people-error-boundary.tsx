import type { ReactNode } from "react";

import { SectionErrorBoundary } from "@/ui/section-error-boundary";

import { t } from "../strings";

export function PeopleErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <SectionErrorBoundary message={t.casa.loadError.message} retryLabel={t.casa.loadError.retry}>
      {children}
    </SectionErrorBoundary>
  );
}
