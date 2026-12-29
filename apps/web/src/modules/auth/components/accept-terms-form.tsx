"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { acceptTermsAction } from "../actions";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";
import { TermsCheckbox } from "./terms-checkbox";

export function AcceptTermsForm({ next }: { next?: string | null } = {}) {
  const { state, isPending, formProps } = useFormKeepingFields(acceptTermsAction);

  return (
    <form {...formProps} className="flex flex-col gap-4">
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
