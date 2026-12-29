"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/dialog";
import { interpolate } from "@/lib/interpolate";
import { useActionInTransition } from "@/lib/use-action-in-transition";

import { leaveHouseholdAction } from "../actions";
import { t } from "../strings";

export type LeavingHousehold = { id: string; name: string; restorableUntil: string };

export function LeaveHouseholdDialog({
  household,
  open,
  onOpenChange,
  isLastMember,
}: {
  household: LeavingHousehold;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLastMember: boolean;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.leaveFailed);

  function handleConfirm() {
    run(() => leaveHouseholdAction(household.id));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {interpolate(t.casa.leaveDialog.title, "{name}", household.name)}
          </DialogTitle>
          <DialogDescription>
            {isLastMember
              ? interpolate(
                  t.casa.leaveDialog.lastMemberDescription,
                  "{date}",
                  household.restorableUntil,
                )
              : t.casa.leaveDialog.description}
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t.casa.leaveDialog.cancel}
          </Button>
          <Button type="button" variant="destructive" disabled={isPending} onClick={handleConfirm}>
            {t.casa.leaveDialog.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
