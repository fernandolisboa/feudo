"use client";

import Link from "next/link";
import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { signInAction } from "../actions";
import { withNextPath } from "../next-redirect";
import { t } from "../strings";
import { ResendVerificationForm } from "./resend-verification-form";
import { useFormKeepingFields } from "./use-form-keeping-fields";

export function SignInForm({ next }: { next?: string | null } = {}) {
  const { state, isPending, formProps } = useFormKeepingFields(signInAction);

  return (
    <div className="flex flex-col gap-4">
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
      {"unconfirmedEmail" in state ? (
        <ResendVerificationForm
          key={state.unconfirmedEmail}
          email={state.unconfirmedEmail}
          next={next}
        />
      ) : null}

      <form {...formProps} className="flex flex-col gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">{t.signIn.emailLabel}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="password">{t.signIn.passwordLabel}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>

        <Button type="submit" disabled={isPending}>
          {t.signIn.submit}
        </Button>

        <p className="text-muted-foreground text-sm">
          <Link
            href={withNextPath("/entrar/link-magico", next)}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.signIn.magicLinkLink}
          </Link>
        </p>

        <p className="text-muted-foreground text-sm">
          <Link
            href={withNextPath("/esqueci-a-senha", next)}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.signIn.forgotPasswordLink}
          </Link>
        </p>

        <p className="text-muted-foreground text-sm">
          {t.signIn.noAccount}{" "}
          <Link
            href={withNextPath("/registrar", next)}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.signIn.signUpLink}
          </Link>
        </p>
      </form>
    </div>
  );
}
