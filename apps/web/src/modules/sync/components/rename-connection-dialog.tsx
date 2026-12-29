"use client";

import { useActionState, useEffect, useState } from "react";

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
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";

import { renameConnectionAction } from "../actions";
import { t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH } from "../validation";
import { catchRejectedRequest } from "./catch-rejected-request";

type RenameConnectionDialogProps = { connectionId: string; institutionName: string };

const renameConnection = catchRejectedRequest(renameConnectionAction);

export function RenameConnectionDialog(props: RenameConnectionDialogProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>
        {t.connections.renameAction}
      </DialogTrigger>
      <DialogContent>
        <RenameConnectionForm {...props} onOpenChange={setOpen} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function RenameConnectionForm({
  connectionId,
  institutionName,
  onOpenChange,
}: RenameConnectionDialogProps & { onOpenChange: (open: boolean) => void }) {
  const [state, formAction, isPending] = useActionState(renameConnection, initialActionState);
  // An effect rather than useCloseOnSuccess, which would set the parent's state
  // while this child renders.
  useEffect(() => {
    if (state.status === "success") {
      onOpenChange(false);
    }
  }, [state, onOpenChange]);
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
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {t.connections.renameDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {t.connections.renameDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
