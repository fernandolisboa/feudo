"use client";

import { useState, type ReactNode } from "react";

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

import { disconnectAppAction } from "../actions";
import type { ArcaConnectionView } from "../page-props";
import { t } from "../strings";

// The button that opened the dialog is gone after disconnecting, so focus
// would fall back to the top of the page.
function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

// The compact form stands alone, for the page where withdrawing the consent
// must not depend on accepting new terms: it takes no room without a
// connection, but stays mounted so the confirmation survives the refresh.
export function ArcaConnectionSection({
  connection,
  compact = false,
}: {
  connection: ArcaConnectionView | null;
  compact?: boolean;
}) {
  const copy = t.arcaConnection;
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();
  const [disconnectedMessage, setDisconnectedMessage] = useState<string | null>(null);

  const framed = (content: ReactNode) =>
    compact ? (
      <section className="border-border bg-card w-full max-w-sm rounded-lg border p-6">
        <h2 className="font-heading text-lg">{copy.sectionTitle}</h2>
        <div className="mt-3">{content}</div>
      </section>
    ) : (
      content
    );

  if (!connection) {
    if (compact && !disconnectedMessage) {
      return null;
    }
    return framed(
      <div className="flex flex-col items-start gap-3">
        {disconnectedMessage ? (
          <Alert ref={focusOnMount} role="status" tabIndex={-1}>
            <AlertDescription>{disconnectedMessage}</AlertDescription>
          </Alert>
        ) : null}
        {compact ? null : (
          <p className="text-muted-foreground max-w-prose text-sm">{copy.notConnected}</p>
        )}
      </div>,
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

  return framed(
    <div className="flex flex-col items-start gap-3">
      <dl className="grid max-w-prose grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="mb-2 break-words tabular-nums sm:mb-0">{value}</dd>
          </div>
        ))}
      </dl>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger render={<Button type="button" variant="outline" />}>
          {copy.disconnect}
        </DialogTrigger>
        <DialogContent>
          <DisconnectBody
            appName={appName}
            onOpenChange={setOpen}
            holdWhile={holdWhile}
            onDisconnected={setDisconnectedMessage}
          />
        </DialogContent>
      </Dialog>
    </div>,
  );
}

function DisconnectBody({
  appName,
  onOpenChange,
  holdWhile,
  onDisconnected,
}: {
  appName: string;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
  onDisconnected: (message: string) => void;
}) {
  const copy = t.arcaConnection;
  const { errorMessage, isPending, run } = useActionInTransition(copy.failed);

  useHoldDialog(holdWhile, isPending);

  return (
    <>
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
          focusableWhenDisabled
          className="data-disabled:opacity-50"
          onClick={() => {
            run(async () => {
              const result = await disconnectAppAction();
              if (result.status === "success") {
                onOpenChange(false);
                onDisconnected(interpolate(result.message, "{app}", appName));
              }
              return result;
            });
          }}
        >
          {copy.dialog.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
