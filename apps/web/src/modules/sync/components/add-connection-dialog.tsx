"use client";

import { useActionState, useEffect, useState } from "react";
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
import { initialActionState } from "@/lib/action-state";

import { addConnectionAction } from "../actions";
import { t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH } from "../validation";
import { ConsentCheckbox } from "./consent-checkbox";

export function AddConnectionDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <Plus className="size-4" />
        {t.connections.addAction}
      </DialogTrigger>
      <DialogContent>
        <AddConnectionForm onOpenChange={setOpen} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function AddConnectionForm({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [state, formAction, isPending] = useActionState(addConnectionAction, initialActionState);
  // An effect, so a submit sent before the dialog was closed and reopened does
  // not close the new one.
  useEffect(() => {
    if (state.status === "success") {
      onOpenChange(false);
    }
  }, [state, onOpenChange]);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [providerItemId, setProviderItemId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{t.connections.addDialog.title}</DialogTitle>
        <DialogDescription>{t.connections.addDialog.description}</DialogDescription>
      </DialogHeader>

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="add-connection-item-id">{t.connections.addDialog.itemIdLabel}</Label>
        <Input
          id="add-connection-item-id"
          name="providerItemId"
          autoComplete="off"
          spellCheck={false}
          placeholder="00000000-0000-0000-0000-000000000000"
          required
          value={providerItemId}
          onChange={(event) => {
            setProviderItemId(event.target.value);
          }}
        />
      </div>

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

      <ConsentCheckbox />

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {t.connections.addDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {t.connections.addDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
