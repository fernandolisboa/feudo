"use client";

import { useState } from "react";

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

import { disconnectAppAction } from "../actions";
import type { ArcaConnectionView } from "../page-props";
import { t } from "../strings";

// The button that opened the dialog is gone after disconnecting, so focus
// would fall back to the top of the page.
function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

export function ArcaConnectionSection({ connection }: { connection: ArcaConnectionView | null }) {
  const copy = t.arcaConnection;
  const [open, setOpen] = useState(false);
  const [disconnectedMessage, setDisconnectedMessage] = useState<string | null>(null);
  const { errorMessage, isPending, run, clearError } = useActionInTransition(copy.failed);

  if (!connection) {
    return (
      <div className="flex flex-col items-start gap-3">
        {disconnectedMessage ? (
          <Alert ref={focusOnMount} role="status" tabIndex={-1}>
            <AlertDescription>{disconnectedMessage}</AlertDescription>
          </Alert>
        ) : null}
        <p className="text-muted-foreground max-w-prose text-sm">{copy.notConnected}</p>
      </div>
    );
  }

  const { appName } = connection;
  const rows = [
    [copy.household, connection.householdName],
    [interpolate(copy.scopes, "{app}", appName), connection.scopeLabels.join(", ")],
    [copy.connectedOn, connection.connectedOn],
    [copy.validUntil, connection.validUntil],
    [copy.lastRead, connection.lastRead ?? copy.neverRead],
  ] as const;

  return (
    <div className="flex flex-col items-start gap-3">
      <dl className="grid max-w-prose grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="mb-2 break-words tabular-nums sm:mb-0">{value}</dd>
          </div>
        ))}
      </dl>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          clearError();
          setOpen(next);
        }}
      >
        <DialogTrigger render={<Button type="button" variant="outline" />}>
          {copy.disconnect}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{interpolate(copy.dialog.title, "{app}", appName)}</DialogTitle>
            <DialogDescription>
              {copy.dialog.description.replaceAll("{app}", appName)}
            </DialogDescription>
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
              onClick={() => {
                clearError();
                setOpen(false);
              }}
            >
              {copy.dialog.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              focusableWhenDisabled
              className="data-disabled:opacity-50"
              onClick={() => {
                run(async () => {
                  const result = await disconnectAppAction();
                  if (result.status === "success") {
                    setOpen(false);
                    setDisconnectedMessage(interpolate(result.message, "{app}", appName));
                  }
                  return result;
                });
              }}
            >
              {copy.dialog.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
