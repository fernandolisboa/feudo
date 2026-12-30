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
  DialogTrigger,
} from "@/ui/dialog";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";

import { deleteConnectionAction } from "../actions";
import { t } from "../strings";
import { useAnnouncedAction } from "./announcements";
import { catchRejectedRequest } from "./catch-rejected-request";

const deleteConnection = catchRejectedRequest(deleteConnectionAction);

type DeleteConnectionDialogProps = { connectionId: string; institutionName: string };

export function DeleteConnectionDialog(props: DeleteConnectionDialogProps) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={interpolate(
              t.connections.deleteActionFor,
              "{institution}",
              props.institutionName,
            )}
          />
        }
      >
        {t.connections.deleteAction}
      </DialogTrigger>
      <DialogContent>
        <DeleteConnectionForm {...props} onClose={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards the last error.
function DeleteConnectionForm({
  connectionId,
  institutionName,
  onClose,
  holdWhile,
}: DeleteConnectionDialogProps & {
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const announcedDelete = useAnnouncedAction(deleteConnection);
  const [state, formAction, isPending] = useActionState(announcedDelete, initialActionState);
  useHoldDialog(holdWhile, isPending);
  // An effect rather than useCloseOnSuccess, which would set the parent's state
  // while this child renders.
  useEffect(() => {
    if (state.status === "success") {
      onClose(false);
    }
  }, [state, onClose]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="connectionId" value={connectionId} />
      <DialogHeader>
        <DialogTitle>
          {interpolate(t.connections.deleteDialog.title, "{institution}", institutionName)}
        </DialogTitle>
        <DialogDescription render={<div />} className="flex flex-col gap-2">
          {t.connections.deleteDialog.description.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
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
            onClose(false);
          }}
        >
          {t.connections.deleteDialog.cancel}
        </Button>
        <Button type="submit" variant="destructive" disabled={isPending}>
          {isPending ? t.connections.deleteDialog.submitting : t.connections.deleteDialog.confirm}
        </Button>
      </DialogFooter>
    </form>
  );
}
