"use client";

import Link from "next/link";
import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { requestPasswordResetAction } from "../actions";
import { withNextPath } from "../next-redirect";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";

export function ForgotPasswordForm({
  next,
  hideBackLink = false,
}: { next?: string | null; hideBackLink?: boolean } = {}) {
  const { state, isPending, formProps } = useFormKeepingFields(requestPasswordResetAction);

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
        <Label htmlFor="email">{t.forgotPassword.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>

      <Button type="submit" disabled={isPending}>
        {t.forgotPassword.submit}
      </Button>

      {hideBackLink ? null : (
        <p className="text-muted-foreground text-sm">
          <Link
            href={withNextPath("/entrar", next)}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.forgotPassword.backToSignIn}
          </Link>
        </p>
      )}
    </form>
  );
}
