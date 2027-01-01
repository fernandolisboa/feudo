"use client";

import { startTransition, useActionState, useRef, useState } from "react";

import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { initialActionState } from "@/lib/action-state";
import { MIN_CALENDAR_DATE } from "@/lib/calendar-date";
import { formatIsoDate } from "@/lib/format-date";
import { interpolate } from "@/lib/interpolate";
import { blockWriteWhenOffline } from "@/lib/offline-writes";

import { updateAnalysisStartAction } from "../actions";
import { t } from "../strings";

export function AnalysisStartForm({
  householdId,
  analysisStart,
  todayIso,
  canManage,
  hasOwnStarts,
}: {
  householdId: string;
  analysisStart: string | null;
  todayIso: string;
  canManage: boolean;
  hasOwnStarts: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    updateAnalysisStartAction,
    initialActionState,
  );
  const strings = t.casa.analysisStart;
  const everything = hasOwnStarts ? strings.followersEverything : strings.everything;
  const since = hasOwnStarts ? strings.followersSince : strings.since;
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ from: analysisStart, value: analysisStart ?? "" });
  if (draft.from !== analysisStart) {
    setDraft({ from: analysisStart, value: analysisStart ?? "" });
  }

  if (!canManage) {
    return (
      <p className="text-sm tabular-nums">
        {analysisStart === null
          ? everything
          : interpolate(since, "{date}", formatIsoDate(analysisStart))}
      </p>
    );
  }

  function countEverything() {
    if (blockWriteWhenOffline()) {
      return;
    }
    const formData = new FormData();
    formData.set("householdId", householdId);
    formData.set("intent", "clear");
    startTransition(() => {
      formAction(formData);
    });
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-2">
      <form action={formAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="householdId" value={householdId} />
        <input type="hidden" name="intent" value="set" />
        <Label htmlFor="analysis-start" className="text-muted-foreground font-normal">
          {strings.label}
        </Label>
        <Input
          ref={inputRef}
          id="analysis-start"
          name="analysisStart"
          type="date"
          min={MIN_CALENDAR_DATE}
          max={todayIso}
          required
          value={draft.value}
          onChange={(event) => {
            setDraft({ from: analysisStart, value: event.target.value });
          }}
          className="w-40"
        />
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {strings.save}
        </Button>
        {analysisStart === null ? (
          <span className="text-muted-foreground text-[13px]">{everything}</span>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending}
            onClick={countEverything}
          >
            {strings.clear}
          </Button>
        )}
      </form>
      {state.status === "success" ? (
        <p role="status" className="text-muted-foreground text-xs">
          {state.message}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="text-destructive text-xs">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
