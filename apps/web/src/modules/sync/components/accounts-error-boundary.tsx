import type { ReactNode } from "react";

import { SectionErrorBoundary } from "@/ui/section-error-boundary";

import { t } from "../strings";

export function AccountsErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <SectionErrorBoundary
      message={t.accounts.loadError.message}
      retryLabel={t.accounts.loadError.retry}
    >
      {children}
    </SectionErrorBoundary>
  );
}
