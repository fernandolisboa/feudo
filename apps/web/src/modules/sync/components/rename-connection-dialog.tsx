"use client";

import { useActionState, useState } from "react";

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
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";

import { renameConnectionAction } from "../actions";
import { t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH } from "../validation";
import { useAnnouncedAction } from "./announcements";
import { catchRejectedRequest } from "./catch-rejected-request";

type RenameConnectionDialogProps = { connectionId: string; institutionName: string };

const renameConnection = catchRejectedRequest(renameConnectionAction);

export function RenameConnectionDialog(props: RenameConnectionDialogProps) {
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
              t.connections.renameActionFor,
              "{institution}",
              props.institutionName,
            )}
          />
        }
      >
        {t.connections.renameAction}
      </DialogTrigger>
      <DialogContent>
        <RenameConnectionForm {...props} onClose={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function RenameConnectionForm({
  connectionId,
  institutionName,
  onClose,
  holdWhile,
}: RenameConnectionDialogProps & {
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const announcedRename = useAnnouncedAction(renameConnection);
  const [state, formAction, isPending] = useActionState(announcedRename, initialActionState);
  useHoldDialog(holdWhile, isPending);
  useCloseOnSuccess(state, onClose);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [name, setName] = useState(institutionName);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="connectionId" value={connectionId} />
      <DialogHeader>
        <DialogTitle>
          {interpolate(t.connections.renameDialog.title, "{institution}", institutionName)}
        </DialogTitle>
        <DialogDescription>{t.connections.renameDialog.description}</DialogDescription>
      </DialogHeader>

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`rename-connection-${connectionId}`}>
          {t.connections.renameDialog.label}
        </Label>
        <Input
          id={`rename-connection-${connectionId}`}
          name="institutionName"
          autoComplete="off"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          maxLength={INSTITUTION_NAME_MAX_LENGTH}
          required
        />
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            onClose(false);
          }}
        >
          {t.connections.renameDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t.connections.renameDialog.submitting : t.connections.renameDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
