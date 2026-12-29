"use client";

import { useActionState, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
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
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";

import { addConnectionAction } from "../actions";
import { t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH } from "../validation";
import { catchRejectedRequest } from "./catch-rejected-request";
import { ConsentCheckbox } from "./consent-checkbox";
import { ConsentTopics } from "./consent-topics";

const addConnection = catchRejectedRequest(addConnectionAction);

export function AddConnectionDialog({ householdId }: { householdId: string }) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <Plus className="size-4" />
        {t.connections.addAction}
      </DialogTrigger>
      <DialogContent>
        <AddConnectionForm householdId={householdId} onClose={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards what was typed and
// the last error.
function AddConnectionForm({
  householdId,
  onClose,
  holdWhile,
}: {
  householdId: string;
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [state, formAction, isPending] = useActionState(addConnection, initialActionState);
  useHoldDialog(holdWhile, isPending);
  // An effect rather than useCloseOnSuccess, which would set the parent's state
  // while this child renders.
  useEffect(() => {
    if (state.status === "success") {
      onClose(false);
    }
  }, [state, onClose]);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [providerItemId, setProviderItemId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="householdId" value={householdId} />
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

      <Collapsible className="flex flex-col">
        <CollapsibleTrigger className="text-brand hover:text-brand-hover text-sm underline underline-offset-4">
          {t.consent.readText}
        </CollapsibleTrigger>
        <CollapsibleContent
          role="region"
          aria-label={t.consent.textRegion}
          tabIndex={0}
          className="focus-visible:ring-ring/50 border-border max-h-60 overflow-y-auto rounded-md border p-3 outline-none focus-visible:ring-3"
        >
          <ConsentTopics headingLevel="h3" />
        </CollapsibleContent>
      </Collapsible>

      <ConsentCheckbox />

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
