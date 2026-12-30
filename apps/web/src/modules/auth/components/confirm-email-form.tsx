"use client";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { confirmEmailAction } from "../actions";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";

export function ConfirmEmailForm({
  email,
  token,
  next,
}: {
  email: string;
  token: string;
  next?: string | null;
}) {
  const { state, isPending, formProps } = useFormKeepingFields(confirmEmailAction);

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <dl className="flex flex-col gap-1.5">
        <dt className="text-sm leading-none font-medium">{t.confirmEmail.emailLabel}</dt>
        <dd className="text-sm break-all">{email}</dd>
      </dl>
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">{t.confirmEmail.passwordLabel}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>

      <Button type="submit" disabled={isPending}>
        {t.confirmEmail.submit}
      </Button>
    </form>
  );
}
