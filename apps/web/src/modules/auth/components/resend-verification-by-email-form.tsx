"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { resendVerificationAction } from "../actions";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";

export function ResendVerificationByEmailForm({ next }: { next?: string | null } = {}) {
  const { state, isPending, formProps } = useFormKeepingFields(resendVerificationAction);

  return (
    <form {...formProps} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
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

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t.verifyEmail.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>

      <Button type="submit" disabled={isPending}>
        {t.verifyEmail.sendNewLink}
      </Button>
    </form>
  );
}
