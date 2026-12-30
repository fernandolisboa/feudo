"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";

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
import { useAnnouncedAction } from "@/ui/toast";

import { addConnectionAction } from "../actions";
import type { SyncFormState } from "../form-state";
import { t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH, normalizeProviderItemId } from "../validation";
import { catchRejectedRequest } from "./catch-rejected-request";
import { ConsentStep } from "./consent-step";
import { ItemIdField } from "./item-id-field";
import { ConfirmationCheckbox } from "./confirmation-checkbox";

const addConnection = catchRejectedRequest(addConnectionAction);

export function AddConnectionDialog({
  householdId,
  viewerId,
}: {
  householdId: string;
  viewerId: string;
}) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <Plus className="size-4" />
        {t.connections.addAction}
      </DialogTrigger>
      <DialogContent>
        <AddConnectionForm
          householdId={householdId}
          viewerId={viewerId}
          onClose={setOpen}
          holdWhile={holdWhile}
        />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function AddConnectionForm({
  householdId,
  viewerId,
  onClose,
  holdWhile,
}: {
  householdId: string;
  viewerId: string;
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const announcedAdd = useAnnouncedAction(addConnection);
  const [state, formAction, isPending] = useActionState<SyncFormState, FormData>(
    announcedAdd,
    initialActionState,
  );
  useHoldDialog(holdWhile, isPending);
  useCloseOnSuccess(state, onClose);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [providerItemId, setProviderItemId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [isConfirmed, setIsConfirmed] = useState(false);
  const confirmable =
    state.status === "error" &&
    state.confirmable?.itemId === normalizeProviderItemId(providerItemId)
      ? state.confirmable
      : null;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="viewerId" value={viewerId} />
      <DialogHeader>
        <DialogTitle>{t.connections.addDialog.title}</DialogTitle>
        <DialogDescription>{t.connections.addDialog.description}</DialogDescription>
      </DialogHeader>

      {state.status === "error" && !state.field ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <ItemIdField
        id="add-connection-item-id"
        label={t.connections.addDialog.itemIdLabel}
        value={providerItemId}
        onChange={(value) => {
          setProviderItemId(value);
          setIsConfirmed(false);
        }}
        error={state.status === "error" && state.field ? state : null}
      />

      {confirmable ? (
        <ConfirmationCheckbox
          confirmation={confirmable.confirmation}
          checked={isConfirmed}
          onChange={setIsConfirmed}
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="add-connection-institution-name">{t.form.institutionNameLabel}</Label>
        <Input
          id="add-connection-institution-name"
          name="institutionName"
          autoComplete="off"
          maxLength={INSTITUTION_NAME_MAX_LENGTH}
          value={institutionName}
          onChange={(event) => {
            setInstitutionName(event.target.value);
          }}
        />
        <p className="text-muted-foreground text-xs">{t.form.institutionNameHelp}</p>
      </div>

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
          {t.connections.addDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t.connections.addDialog.submitting : t.connections.addDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
