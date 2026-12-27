"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/ui/button";
import { initialActionState } from "@/lib/action-state";
import { interpolateAll } from "@/lib/interpolate";

import { requestAnalysisAction } from "../actions";
import { t } from "../strings";

function quotaText(remaining: number, limit: number, inProgress: boolean): string {
  if (inProgress) {
    return t.panel.inProgress;
  }
  if (remaining === 0) {
    return interpolateAll(t.panel.exhausted, { limit: String(limit) });
  }
  const template = remaining === 1 ? t.panel.remainingOne : t.panel.remaining;
  return interpolateAll(template, { remaining: String(remaining), limit: String(limit) });
}

export function RequestAnalysisControl({
  remaining,
  limit,
  inProgress,
  label = t.panel.request,
  inline = false,
  primary = false,
}: {
  remaining: number;
  limit: number;
  inProgress: boolean;
  label?: string;
  inline?: boolean;
  primary?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(requestAnalysisAction, initialActionState);

  const quota = (
    <p className="text-muted-foreground text-[13px]">{quotaText(remaining, limit, inProgress)}</p>
  );
  const form = (
    <form action={formAction}>
      <Button
        type="submit"
        variant={primary ? "default" : "outline"}
        disabled={isPending || inProgress || remaining === 0}
      >
        <Sparkles
          aria-hidden
          className={isPending ? "size-4 animate-pulse motion-reduce:animate-none" : "size-4"}
        />
        {isPending ? t.panel.pending : label}
      </Button>
    </form>
  );

  return (
    <div className={inline ? "flex flex-col gap-1" : "mt-6 flex flex-col gap-1"}>
      {inline ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {form}
          {quota}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {quota}
          {form}
        </div>
      )}
      {state.status === "idle" ? null : (
        <p
          role="status"
          className={
            state.status === "error"
              ? "text-destructive text-[13px]"
              : state.status === "info"
                ? "text-muted-foreground text-[13px]"
                : "text-[13px]"
          }
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
