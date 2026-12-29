import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  overline,
  title,
  actions,
  actionsClassName,
}: {
  overline: string;
  title: string;
  actions?: ReactNode;
  actionsClassName?: string;
}) {
  return (
    <div className="page-header">
      <div className="page-header-heading">
        <p className="page-header-overline">{overline}</p>
        <h1 className="page-header-title">{title}</h1>
      </div>
      {actions ? (
        <div
          className={cn("page-header-actions flex flex-wrap items-center gap-2", actionsClassName)}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}
