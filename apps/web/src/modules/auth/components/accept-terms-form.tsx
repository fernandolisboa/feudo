"use client";

import { useActionState } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { initialActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { acceptTermsAction } from "../actions";
import { t } from "../strings";
import { TermsCheckbox } from "./terms-checkbox";

export function AcceptTermsForm({ next }: { next?: string | null } = {}) {
  const [state, formAction, isPending] = useActionState(
    refuseWhenOffline(acceptTermsAction, t.errors.offline),
    initialActionState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
      <TermsCheckbox />
      <Button type="submit" disabled={isPending}>
        {t.acceptTerms.submit}
      </Button>
    </form>
  );
}
