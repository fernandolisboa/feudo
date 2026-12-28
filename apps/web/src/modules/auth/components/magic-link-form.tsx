"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { initialActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { requestMagicLinkAction } from "../actions";
import { withNextPath } from "../next-redirect";
import { t } from "../strings";

export function MagicLinkForm({ next }: { next?: string | null } = {}) {
  const [state, formAction, isPending] = useActionState(
    refuseWhenOffline(requestMagicLinkAction, t.errors.offline),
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

      {state.status === "success" ? (
        <Alert>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t.magicLink.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>

      <Button type="submit" disabled={isPending}>
        {t.magicLink.submit}
      </Button>

      <p className="text-muted-foreground text-sm">
        <Link
          href={withNextPath("/entrar", next)}
          className="text-brand hover:text-brand-hover underline underline-offset-4"
        >
          {t.magicLink.backToSignIn}
        </Link>
      </p>
    </form>
  );
}
