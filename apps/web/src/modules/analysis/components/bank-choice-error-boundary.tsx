import type { ReactNode } from "react";

import { SectionErrorBoundary } from "@/ui/section-error-boundary";

import { t } from "../strings";

export function BankChoiceErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <SectionErrorBoundary message={t.choice.loadFailed} retryLabel={t.choice.retry}>
      {children}
    </SectionErrorBoundary>
  );
}

export function BankChoicePendingErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <SectionErrorBoundary message={t.choice.pending.loadFailed} retryLabel={t.choice.pending.retry}>
      {children}
    </SectionErrorBoundary>
  );
}
