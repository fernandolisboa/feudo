"use client";

import Link from "next/link";
import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { signUpAction } from "../actions";
import { withNextPath } from "../next-redirect";
import { t } from "../strings";
import { useFormKeepingFields } from "./use-form-keeping-fields";
import { TermsCheckbox } from "./terms-checkbox";

export function SignUpForm({ next }: { next?: string | null } = {}) {
  const { state, isPending, formProps } = useFormKeepingFields(signUpAction);

  return (
    <form {...formProps} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">{t.signUp.nameLabel}</Label>
        <Input id="name" name="name" autoComplete="name" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t.signUp.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">{t.signUp.passwordLabel}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>

      <TermsCheckbox />

      <Button type="submit" disabled={isPending}>
        {t.signUp.submit}
      </Button>

      <p className="text-muted-foreground text-sm">
        {t.signUp.alreadyHaveAccount}{" "}
        <Link
          href={withNextPath("/entrar", next)}
          className="text-brand hover:text-brand-hover underline underline-offset-4"
        >
          {t.signUp.signInLink}
        </Link>
      </p>
    </form>
  );
}
