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
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { useActionInTransition } from "@/lib/use-action-in-transition";
import { useAnnouncedAction } from "@/ui/toast";

import { removeCredentialsAction } from "../actions";
import { t } from "../strings";

export function RemoveCredentialsDialog({ viewerId }: { viewerId: string }) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>
        {t.connections.removeCredentialsAction}
      </DialogTrigger>
      <DialogContent>
        <RemoveCredentialsConfirmation
          viewerId={viewerId}
          onClose={setOpen}
          holdWhile={holdWhile}
        />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards the last error.
function RemoveCredentialsConfirmation({
  viewerId,
  onClose,
  holdWhile,
}: {
  viewerId: string;
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.requestFailed);
  useHoldDialog(holdWhile, isPending);
  const removeCredentials = useAnnouncedAction(removeCredentialsAction);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t.connections.removeCredentialsDialog.title}</DialogTitle>
        <DialogDescription>{t.connections.removeCredentialsDialog.description}</DialogDescription>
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
            onClose(false);
          }}
        >
          {t.connections.removeCredentialsDialog.cancel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={() => {
            run(async () => {
              const result = await removeCredentials(viewerId);
              if (result.status === "success") {
                onClose(false);
              }
              return result;
            });
          }}
        >
          {isPending
            ? t.connections.removeCredentialsDialog.submitting
            : t.connections.removeCredentialsDialog.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
