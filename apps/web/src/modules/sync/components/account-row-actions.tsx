"use client";

import { startTransition, useActionState, useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { initialActionState } from "@/lib/action-state";
import { MIN_CALENDAR_DATE } from "@/lib/calendar-date";
import { blockWriteWhenOffline } from "@/lib/offline-writes";
import { useCloseOnSuccess } from "@/lib/use-close-on-success";

import { relabelAccountAction } from "../actions";
import type { AccountLabel } from "../repository";
import { t } from "../strings";
import { useAnnouncedAction } from "./announcements";

function SharedSinceForm({
  accountId,
  title,
  initialDate,
  todayIso,
  error,
  isPending,
  formAction,
  onCancel,
  holdWhile,
}: {
  accountId: string;
  title: string;
  initialDate: string;
  todayIso: string;
  error: string | null;
  isPending: boolean;
  formAction: (formData: FormData) => void;
  onCancel: () => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const [sharedSince, setSharedSince] = useState(initialDate);
  const inputId = `shared-since-${accountId}`;
  useHoldDialog(holdWhile, isPending);

  return (
    <form action={formAction} className="flex flex-col gap-4 text-left">
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="label" value="shared" />
      <DialogHeader>
        <DialogTitle className="leading-snug">{title}</DialogTitle>
      </DialogHeader>
      {error !== null ? <ErrorAlert message={error} /> : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId}>{t.accounts.sharedDialog.label}</Label>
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
  label,
  sharedSince,
  defaultSharedSince,
  todayIso,
}: {
  accountId: string;
  accountName: string;
  label: AccountLabel;
  sharedSince: string | null;
  defaultSharedSince: string;
  todayIso: string;
}) {
  const relabelAccount = useAnnouncedAction(relabelAccountAction);
  const [state, formAction, isPending] = useActionState(relabelAccount, initialActionState);
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const [dismissedState, setDismissedState] = useState(state);
  const shared = label === "shared";
  const dateAction = shared ? t.accounts.rowActions.changeDate : t.accounts.rowActions.markShared;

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
            {dateAction}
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
          <SharedSinceForm
            accountId={accountId}
            title={`${dateAction}: ${accountName}`}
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
