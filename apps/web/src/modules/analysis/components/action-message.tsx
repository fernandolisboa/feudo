import Link from "next/link";

import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { AiActionState } from "../action-state";
import { t } from "../strings";

export function ActionMessage({ state }: { state: AiActionState }) {
  if (state.status === "idle") {
    return null;
  }
  return (
    <div className="flex flex-col items-start">
      <p
        role="status"
        className={cn(
          "text-[13px]",
          state.status === "error" && "text-destructive",
          state.status === "info" && "text-muted-foreground",
        )}
      >
        {state.message}
      </p>
      {state.settingsLink ? (
        <Link
          href={ROUTES.aiSettings}
          className="text-brand inline-flex min-h-11 items-center text-[13px] font-medium underline-offset-4 hover:underline md:min-h-9"
        >
          {t.outcomes.settingsLink}
        </Link>
      ) : null}
    </div>
  );
}
