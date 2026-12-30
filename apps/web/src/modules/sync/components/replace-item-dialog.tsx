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
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";

import { replaceConnectionItemAction } from "../actions";
import type { SyncFormState } from "../form-state";
import { t } from "../strings";
import { useAnnouncedAction } from "./announcements";
import { catchRejectedRequest } from "./catch-rejected-request";
import { ConsentStep } from "./consent-step";
import { ItemIdField } from "./item-id-field";

type ReplaceItemDialogProps = {
  connectionId: string;
  institutionName: string;
  householdName: string | null;
};

const replaceConnectionItem = catchRejectedRequest(replaceConnectionItemAction);

export function ReplaceItemDialog(props: ReplaceItemDialogProps) {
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
              t.connections.replaceItemActionFor,
              "{institution}",
              props.institutionName,
            )}
          />
        }
      >
        {t.connections.replaceItemAction}
      </DialogTrigger>
      <DialogContent>
        <ReplaceItemForm {...props} onClose={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function ReplaceItemForm({
  connectionId,
  institutionName,
  householdName,
  onClose,
  holdWhile,
}: ReplaceItemDialogProps & {
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const announcedReplace = useAnnouncedAction(replaceConnectionItem);
  const [state, formAction, isPending] = useActionState<SyncFormState, FormData>(
    announcedReplace,
    initialActionState,
  );
  useHoldDialog(holdWhile, isPending);
  useCloseOnSuccess(state, onClose);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [providerItemId, setProviderItemId] = useState("");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="connectionId" value={connectionId} />
      <DialogHeader>
        <DialogTitle className="leading-tight">
          {interpolate(t.connections.replaceItemDialog.title, "{institution}", institutionName)}
        </DialogTitle>
        <DialogDescription render={<div />} className="flex flex-col gap-2">
          <p>{t.connections.replaceItemDialog.description}</p>
          <p>
            {householdName === null
              ? t.connections.replaceItemDialog.newAccountsUnassigned
              : interpolate(
                  t.connections.replaceItemDialog.newAccountsGoTo,
                  "{household}",
                  householdName,
                )}
          </p>
        </DialogDescription>
      </DialogHeader>

      {state.status === "error" && !state.field ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <ItemIdField
        id={`replace-item-id-${connectionId}`}
        label={t.connections.replaceItemDialog.itemIdLabel}
        value={providerItemId}
        onChange={setProviderItemId}
        error={state.status === "error" && state.field ? state : null}
      />

      <ConsentStep />

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            onClose(false);
          }}
        >
          {t.connections.replaceItemDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending
            ? t.connections.replaceItemDialog.submitting
            : t.connections.replaceItemDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
