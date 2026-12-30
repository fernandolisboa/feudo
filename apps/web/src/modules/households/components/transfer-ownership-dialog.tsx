"use client";

import { useActionState } from "react";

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
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { useHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { transferOwnershipAction } from "../actions";
import { t } from "../strings";

export function TransferOwnershipDialog({
  memberId,
  memberName,
  householdId,
  open,
  onOpenChange,
}: {
  memberId: string;
  memberName: string;
  householdId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const held = useHeldWhilePending(onOpenChange);

  return (
    <Dialog open={open} onOpenChange={held.onOpenChange}>
      <DialogContent>
        <TransferOwnershipForm
          memberId={memberId}
          memberName={memberName}
          householdId={householdId}
          onOpenChange={onOpenChange}
          holdWhile={held.holdWhile}
        />
      </DialogContent>
    </Dialog>
  );
}

function TransferOwnershipForm({
  memberId,
  memberName,
  householdId,
  onOpenChange,
  holdWhile,
}: {
  memberId: string;
  memberName: string;
  householdId: string;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [state, formAction, isPending] = useActionState(
    transferOwnershipAction,
    initialActionState,
  );

  useHoldDialog(holdWhile, isPending);

  useCloseOnSuccess(state, onOpenChange);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="memberId" value={memberId} />
      <DialogHeader>
        <DialogTitle>{interpolate(t.casa.transferDialog.title, "{name}", memberName)}</DialogTitle>
        <DialogDescription>
          {interpolate(t.casa.transferDialog.description, "{name}", memberName)}
        </DialogDescription>
      </DialogHeader>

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
          {t.casa.transferDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {t.casa.transferDialog.confirm}
        </Button>
      </DialogFooter>
    </form>
  );
}
