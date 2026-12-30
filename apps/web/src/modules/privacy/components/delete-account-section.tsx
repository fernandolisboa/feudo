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
import { interpolate } from "@/lib/interpolate";
import { useActionInTransition } from "@/lib/use-action-in-transition";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";
import { clearOfflineCopies } from "@/platform/pwa/offline-copies";

import { requestAccountDeletionAction } from "../actions";
import type { DeleteAccountSectionProps } from "../page-props";
import { t } from "../strings";

export function DeleteAccountSection({
  viewerId,
  restorableUntil,
  households,
  othersAreTold,
  compact = false,
}: DeleteAccountSectionProps & { compact?: boolean }) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const copy = t.deleteAccount;

  return (
    <div className="flex flex-col items-start gap-3">
      {compact ? null : (
        <p className="text-muted-foreground max-w-prose text-sm">{copy.description}</p>
      )}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger render={<Button type="button" variant={compact ? "link" : "destructive"} />}>
          {copy.action}
        </DialogTrigger>
        <DialogContent>
          <DeleteAccountBody
            viewerId={viewerId}
            restorableUntil={restorableUntil}
            households={households}
            othersAreTold={othersAreTold}
            onOpenChange={setOpen}
            holdWhile={holdWhile}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteAccountBody({
  viewerId,
  restorableUntil,
  households,
  othersAreTold,
  onOpenChange,
  holdWhile,
}: {
  viewerId: string;
  restorableUntil: string;
  households: DeleteAccountSectionProps["households"];
  othersAreTold: boolean;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.requestFailed);
  const copy = t.deleteAccount;

  useHoldDialog(holdWhile, isPending);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{copy.dialog.title}</DialogTitle>
        <DialogDescription>
          {interpolate(copy.dialog.description, "{date}", restorableUntil)}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2 text-sm">
        <p className="font-medium">{copy.dialog.households}</p>
        {households.length === 0 ? (
          <p className="text-muted-foreground">{copy.dialog.noHouseholds}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {households.map((household) => (
              <li key={household.name} className="flex flex-col gap-0.5">
                {household.lines.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </li>
            ))}
          </ul>
        )}
        {othersAreTold ? (
          <p className="text-muted-foreground">{copy.household.membersTold}</p>
        ) : null}
      </div>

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
            onOpenChange(false);
          }}
        >
          {copy.dialog.cancel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={() => {
            run(async () => {
              await clearOfflineCopies();
              return requestAccountDeletionAction(viewerId);
            });
          }}
        >
          {copy.dialog.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
