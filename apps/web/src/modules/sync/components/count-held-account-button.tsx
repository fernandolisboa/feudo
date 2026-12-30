"use client";

import { useActionState } from "react";

import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { Button } from "@/ui/button";
import { useAnnouncedAction } from "@/ui/toast";

import { countHeldAccountAction } from "../actions";
import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";

const countHeldAccount = catchRejectedRequest(countHeldAccountAction);

export function CountHeldAccountButton({
  accountId,
  accountName,
}: {
  accountId: string;
  accountName: string;
}) {
  const announced = useAnnouncedAction(countHeldAccount);
  const [state, formAction, isPending] = useActionState(announced, initialActionState);
  return (
    <form action={formAction}>
      <input type="hidden" name="accountId" value={accountId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        disabled={isPending}
        focusableWhenDisabled
        aria-label={
          isPending
            ? undefined
            : interpolate(t.connections.countHeldActionFor, "{account}", accountName)
        }
      >
        {isPending ? t.connections.countHeldPending : t.connections.countHeldAction}
      </Button>
      {state.status === "error" ? (
        <p role="alert" className="text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
