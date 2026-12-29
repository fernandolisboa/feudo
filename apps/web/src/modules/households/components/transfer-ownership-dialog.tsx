"use client";

import { useActionState, useEffect } from "react";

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
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { useHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { transferOwnershipAction } from "../actions";
import { t } from "../strings";

export function TransferOwnershipDialog({
  memberId,
  memberName,
  open,
  onOpenChange,
}: {
  memberId: string;
  memberName: string;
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
  onOpenChange,
  holdWhile,
}: {
  memberId: string;
  memberName: string;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [state, formAction, isPending] = useActionState(
    transferOwnershipAction,
    initialActionState,
  );

  useHoldDialog(holdWhile, isPending);

  useEffect(() => {
    if (state.status === "success") {
      onOpenChange(false);
    }
  }, [state, onOpenChange]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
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
