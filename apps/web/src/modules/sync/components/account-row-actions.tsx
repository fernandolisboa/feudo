"use client";

import { startTransition, useActionState, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import type { AccountKind } from "@feudo/core";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { MIN_CALENDAR_DATE } from "@/lib/calendar-date";
import { blockWriteWhenOffline } from "@/lib/offline-writes";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";
import { useAnnouncedAction } from "@/ui/toast";

import { relabelAccountAction } from "../actions";
import { t } from "../strings";
import { SHARED_KINDS, type SharedKind } from "../validation";

export type PersonChoice = {
  memberId: string;
  name: string;
  picked: boolean;
  // Already one of the account's people through a copy held out as this one.
  fromCopy: boolean;
};

function SharingForm({
  accountId,
  title,
  initialKind,
  initialDate,
  people,
  todayIso,
  error,
  isPending,
  formAction,
  onCancel,
  holdWhile,
}: {
  accountId: string;
  title: string;
  initialKind: SharedKind;
  initialDate: string;
  people: PersonChoice[];
  todayIso: string;
  error: string | null;
  isPending: boolean;
  formAction: (formData: FormData) => void;
  onCancel: () => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [kind, setKind] = useState(initialKind);
  const [sharedSince, setSharedSince] = useState(initialDate);
  const [pickedIds, setPickedIds] = useState(
    () => new Set(people.filter((person) => person.picked).map((person) => person.memberId)),
  );
  const kindId = `shared-kind-${accountId}`;
  const inputId = `shared-since-${accountId}`;
  const kinds = SHARED_KINDS.map((value) => ({ value, label: t.accounts.labels[value] }));
  useHoldDialog(holdWhile, isPending);

  function pick(memberId: string, isPicked: boolean) {
    setPickedIds((current) => {
      const next = new Set(current);
      if (isPicked) {
        next.add(memberId);
      } else {
        next.delete(memberId);
      }
      return next;
    });
  }

  return (
    <form action={formAction} className="flex flex-col gap-4 text-left">
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="label" value="shared" />
      <DialogHeader>
        <DialogTitle className="leading-snug wrap-anywhere">{title}</DialogTitle>
      </DialogHeader>
      {error !== null ? <ErrorAlert message={error} /> : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={kindId}>{t.accounts.sharedDialog.kind}</Label>
        <Select
          name="kind"
          items={kinds}
          value={kind}
          onValueChange={(value) => {
            setKind(value ?? initialKind);
          }}
        >
          <SelectTrigger id={kindId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kinds.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {people.length > 0 ? (
        <fieldset className="flex min-w-0 flex-col">
          <legend className="text-sm font-medium">{t.accounts.sharedDialog.people}</legend>
          {people.map((person) => {
            const isChecked = person.fromCopy || pickedIds.has(person.memberId);
            return (
              <Label key={person.memberId} className="min-h-11 font-normal md:min-h-9">
                <Checkbox
                  name="memberIds"
                  value={person.memberId}
                  checked={isChecked}
                  disabled={person.fromCopy}
                  onCheckedChange={(next) => {
                    pick(person.memberId, next);
                  }}
                  // The form reset React runs after an action restores this default.
                  inputRef={(input) => {
                    if (input) {
                      input.defaultChecked = isChecked;
                    }
                  }}
                />
                <span className="min-w-0 leading-snug wrap-anywhere">{person.name}</span>
              </Label>
            );
          })}
        </fieldset>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId}>{t.accounts.sharedDialog.since[kind]}</Label>
        <Input
          id={inputId}
          name="sharedSince"
          type="date"
          min={MIN_CALENDAR_DATE}
          max={todayIso}
          required
          value={sharedSince}
          onChange={(event) => {
            setSharedSince(event.target.value);
          }}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          {t.accounts.sharedDialog.cancel}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t.accounts.sharedDialog.submitting : t.accounts.sharedDialog.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export function AccountRowActions({
  accountId,
  accountName,
  kind,
  sharedSince,
  people,
  defaultSharedSince,
  todayIso,
}: {
  accountId: string;
  accountName: string;
  kind: AccountKind;
  sharedSince: string | null;
  people: PersonChoice[];
  defaultSharedSince: string;
  todayIso: string;
}) {
  const relabelAccount = useAnnouncedAction(relabelAccountAction);
  const [state, formAction, isPending] = useActionState(relabelAccount, initialActionState);
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const [dismissedState, setDismissedState] = useState(state);
  const shared = kind !== "individual";
  const editAction = shared ? t.accounts.rowActions.editSharing : t.accounts.rowActions.markShared;

  const error = state.status === "error" && state !== dismissedState ? state.message : null;

  function changeOpen(next: boolean) {
    setDismissedState(state);
    onOpenChange(next);
  }

  useCloseOnSuccess(state, setOpen);

  function markIndividual() {
    if (blockWriteWhenOffline()) {
      return;
    }
    const formData = new FormData();
    formData.set("accountId", accountId);
    formData.set("label", "individual");
    startTransition(() => {
      formAction(formData);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`${t.accounts.table.actions}: ${accountName}`}
              disabled={isPending}
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={isPending}
            onClick={() => {
              changeOpen(true);
            }}
          >
            {editAction}
          </DropdownMenuItem>
          {shared ? (
            <DropdownMenuItem disabled={isPending} onClick={markIndividual}>
              {t.accounts.rowActions.markIndividual}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {error !== null && !open ? <ErrorAlert message={error} /> : null}
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent>
          <SharingForm
            accountId={accountId}
            title={`${editAction}: ${accountName}`}
            initialKind={kind === "individual" ? "joint" : kind}
            people={people}
            initialDate={sharedSince ?? defaultSharedSince}
            todayIso={todayIso}
            error={error}
            isPending={isPending}
            holdWhile={holdWhile}
            formAction={formAction}
            onCancel={() => {
              changeOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
