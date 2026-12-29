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
  DialogTrigger,
} from "@/ui/dialog";
import { interpolate } from "@/lib/interpolate";
import { useActionInTransition } from "@/lib/use-action-in-transition";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { requestHouseholdDeletionAction } from "../actions";
import { t } from "../strings";

export function DeleteHouseholdSection({
  householdId,
  householdName,
  restorableUntil,
}: {
  householdId: string;
  householdName: string;
  restorableUntil: string;
}) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const copy = t.casa.deleteHousehold;

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-muted-foreground max-w-prose text-sm">{copy.description}</p>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger render={<Button type="button" variant="destructive" />}>
          {copy.action}
        </DialogTrigger>
        <DialogContent>
          <DeleteHouseholdBody
            householdId={householdId}
            householdName={householdName}
            restorableUntil={restorableUntil}
            onOpenChange={setOpen}
            holdWhile={holdWhile}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteHouseholdBody({
  householdId,
  householdName,
  restorableUntil,
  onOpenChange,
  holdWhile,
}: {
  householdId: string;
  householdName: string;
  restorableUntil: string;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.deleteHouseholdFailed);
  const copy = t.casa.deleteHousehold;

  useHoldDialog(holdWhile, isPending);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{interpolate(copy.dialog.title, "{name}", householdName)}</DialogTitle>
        <DialogDescription>
          {interpolate(copy.dialog.description, "{date}", restorableUntil)}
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
          disabled={isPending}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {copy.dialog.cancel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={() => {
            run(() => requestHouseholdDeletionAction(householdId));
          }}
        >
          {copy.dialog.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
