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
  DialogTrigger,
} from "@/ui/dialog";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";

import { deleteConnectionAction } from "../actions";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";

const deleteConnection = catchRejectedRequest(deleteConnectionAction);

export function DeleteConnectionDialog({
  connectionId,
  institutionName,
}: {
  connectionId: string;
  institutionName: string;
}) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const [state, formAction, isPending] = useActionState(deleteConnection, initialActionState);
  useHoldDialog(holdWhile, isPending);

  useCloseOnSuccess(state, setOpen);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>
        {t.connections.deleteAction}
      </DialogTrigger>
      <DialogContent>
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
                setOpen(false);
              }}
            >
              {t.connections.deleteDialog.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending}>
              {isPending
                ? t.connections.deleteDialog.submitting
                : t.connections.deleteDialog.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
