"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { acceptTermsAction } from "../actions";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";
import { TermsCheckbox } from "./terms-checkbox";

export function AcceptTermsForm({
  viewerId,
  next,
  nameToConfirm,
}: {
  viewerId: string;
  next?: string | null;
  nameToConfirm?: string;
}) {
  const { state, isPending, formProps } = useFormKeepingFields(acceptTermsAction);

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <input type="hidden" name="viewerId" value={viewerId} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
      {nameToConfirm === undefined ? null : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">{t.acceptTerms.nameLabel}</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            defaultValue={nameToConfirm}
            maxLength={120}
            required
          />
        </div>
      )}
      <TermsCheckbox />
      <Button type="submit" disabled={isPending}>
        {t.acceptTerms.submit}
      </Button>
    </form>
  );
}
