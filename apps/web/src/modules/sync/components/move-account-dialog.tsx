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
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import type { HouseholdSummary } from "@/modules/households";
import { useAnnouncedAction } from "@/ui/toast";

import { moveAccountAction } from "../actions";
import type { MoveFormState } from "../form-state";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";
import { SeparateAccountsCheckbox } from "./separate-accounts-checkbox";

const moveAccount = catchRejectedRequest(moveAccountAction);

type MoveAccountDialogProps = {
  accountId: string;
  accountName: string;
  destinations: HouseholdSummary[];
};

export function MoveAccountDialog(props: MoveAccountDialogProps) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            aria-label={interpolate(t.connections.moveActionFor, "{account}", props.accountName)}
          />
        }
      >
        {t.connections.moveAction}
      </DialogTrigger>
      <DialogContent>
        <MoveAccountForm {...props} onClose={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

// Lives inside DialogContent, so closing the dialog discards the last error.
function MoveAccountForm({
  accountId,
  accountName,
  destinations,
  onClose,
  holdWhile,
}: MoveAccountDialogProps & {
  onClose: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const announcedMove = useAnnouncedAction(moveAccount);
  const [state, formAction, isPending] = useActionState<MoveFormState, FormData>(
    announcedMove,
    initialActionState,
  );
  useHoldDialog(holdWhile, isPending);
  // An effect rather than useCloseOnSuccess, which would set the parent's state
  // while this child renders.
  useEffect(() => {
    if (state.status === "success") {
      onClose(false);
    }
  }, [state, onClose]);
  const items = destinations.map((household) => ({ value: household.id, label: household.name }));
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const [householdId, setHouseholdId] = useState(items[0]?.value ?? "");
  const [confirmedSeparate, setConfirmedSeparate] = useState(false);
  const isRepeated = state.status === "error" && state.repeatedIn === householdId;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="accountId" value={accountId} />
      <DialogHeader>
        <DialogTitle>
          {interpolate(t.connections.moveDialog.title, "{account}", accountName)}
        </DialogTitle>
        <DialogDescription>{t.connections.moveDialog.description}</DialogDescription>
      </DialogHeader>

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`move-account-${accountId}`}>{t.connections.moveDialog.label}</Label>
        <Select
          name="householdId"
          items={items}
          value={householdId}
          onValueChange={(value) => {
            setHouseholdId(value ?? "");
            setConfirmedSeparate(false);
          }}
        >
          <SelectTrigger id={`move-account-${accountId}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isRepeated ? (
        <SeparateAccountsCheckbox
          label={t.connections.confirmations.move}
          checked={confirmedSeparate}
          onChange={setConfirmedSeparate}
        />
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
          {t.connections.moveDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t.connections.moveDialog.submitting : t.connections.moveDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
