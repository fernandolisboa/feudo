import type { ReactNode } from "react";

import { SectionErrorBoundary } from "@/ui/section-error-boundary";

import { t } from "../strings";

export function AiSettingsErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <SectionErrorBoundary
      message={t.aiSettings.loadError.message}
      retryLabel={t.aiSettings.loadError.retry}
    >
      {children}
    </SectionErrorBoundary>
  );
}
