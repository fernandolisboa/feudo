import type { ReactNode } from "react";

import { SectionErrorBoundary } from "@/ui/section-error-boundary";

import { t } from "../strings";

export function PrivacySectionErrorBoundary({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <SectionErrorBoundary
      message={t.page.sectionError.message}
      retryLabel={t.page.sectionError.retry}
      className={className}
    >
      {children}
    </SectionErrorBoundary>
  );
}
