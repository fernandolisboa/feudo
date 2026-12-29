"use client";

import { useActionState, type ReactNode } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { t } from "../strings";

export function EmailActionForm({
  action,
  label,
  variant,
  email,
  next,
  children,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  variant?: "outline";
  email: string;
  next?: string | null;
  children?: ReactNode;
}) {
  const [state, formAction, isPending] = useActionState(
    refuseWhenOffline(action, t.errors.offline),
    initialActionState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="email" value={email} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {children}

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      {state.status === "success" ? (
        <Alert>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" variant={variant} disabled={isPending}>
        {label}
      </Button>
    </form>
  );
}
