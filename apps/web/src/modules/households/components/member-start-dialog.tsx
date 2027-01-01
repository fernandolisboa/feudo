"use client";

import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { initialActionState } from "@/lib/action-state";
import { MIN_CALENDAR_DATE } from "@/lib/calendar-date";
import { interpolate } from "@/lib/interpolate";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { useHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { updateMemberAnalysisStartAction } from "../actions";
import { t } from "../strings";

type Props = {
  memberId: string;
  memberName: string;
  householdId: string;
  ownStart: string | null;
  todayIso: string;
  onOpenChange: (open: boolean) => void;
};

export function MemberStartDialog({ open, ...props }: Props & { open: boolean }) {
  const held = useHeldWhilePending(props.onOpenChange);

  return (
    <Dialog open={open} onOpenChange={held.onOpenChange}>
      <DialogContent>
        <MemberStartForm {...props} holdWhile={held.holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

function MemberStartForm({
  memberId,
  memberName,
  householdId,
  ownStart,
  todayIso,
  onOpenChange,
  holdWhile,
}: Props & { holdWhile: (isPending: boolean) => void }) {
  const [state, formAction, isPending] = useActionState(
    updateMemberAnalysisStartAction,
    initialActionState,
  );
  const [date, setDate] = useState(ownStart ?? "");
  const strings = t.casa.memberStartDialog;
  const inputId = `member-start-${memberId}`;

  useHoldDialog(holdWhile, isPending);

  useCloseOnSuccess(state, onOpenChange);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="intent" value="set" />
      <DialogHeader>
        <DialogTitle className="leading-snug wrap-anywhere">
          {interpolate(strings.title, "{name}", memberName)}
        </DialogTitle>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>{t.casa.analysisStart.label}</Label>
        <Input
          id={inputId}
          name="analysisStart"
          type="date"
          min={MIN_CALENDAR_DATE}
          max={todayIso}
          required
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
          }}
        />
      </div>

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {strings.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {t.casa.analysisStart.save}
        </Button>
      </DialogFooter>
    </form>
  );
}
