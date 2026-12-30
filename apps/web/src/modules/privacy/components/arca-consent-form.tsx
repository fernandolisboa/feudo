"use client";

import { useState, type ReactNode } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Label } from "@/ui/label";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { useActionInTransition } from "@/lib/use-action-in-transition";

import { decideAppConnectionAction } from "../actions";
import type { ArcaConsentFormProps } from "../arca-consent-page";
import { t } from "../strings";

// Buttons call the action instead of submitting a form: the answer leaves for
// another origin, which `form-action 'self'` blocks on a native submission.
export function ArcaConsentForm({
  appName,
  oauthQuery,
  scopes,
  householdId,
  householdName,
  viewerId,
  accountName,
  accountEmail,
  severalHouseholds,
  switchAccount,
}: ArcaConsentFormProps & { switchAccount?: ReactNode }) {
  const copy = t.arcaConsent;
  const [selected, setSelected] = useState<readonly string[]>([]);
  const { errorMessage, isPending, run } = useActionInTransition(copy.failed);
  const fixed = errorMessage === copy.noData && selected.some((id) => id !== "arca.names");
  const decide = (accept: boolean) => {
    run(() =>
      decideAppConnectionAction({
        oauthQuery,
        householdId,
        viewerId,
        accept,
        scopes: [...selected],
      }),
    );
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-medium break-words">
          {interpolate(copy.household, "{household}", householdName)}
        </p>
        {severalHouseholds ? (
          <p className="text-muted-foreground">
            {interpolate(copy.severalHouseholds, "{app}", appName)}
          </p>
        ) : null}
        <p className="text-muted-foreground">{copy.included}</p>
      </div>

      <div className="flex flex-col items-start">
        <p className="break-words">
          {interpolateAll(copy.account, { name: accountName, email: accountEmail })}
        </p>
        {switchAccount}
      </div>

      <fieldset className="flex flex-col">
        <legend className="font-medium">{interpolate(copy.scopesLabel, "{app}", appName)}</legend>
        {scopes.map((scope) => (
          <div key={scope.id} className="flex items-center gap-2">
            <Checkbox
              id={scope.id}
              checked={selected.includes(scope.id)}
              onCheckedChange={(checked) => {
                setSelected((current) =>
                  checked ? [...current, scope.id] : current.filter((id) => id !== scope.id),
                );
              }}
            />
            <Label htmlFor={scope.id} className="min-h-11 flex-1 font-normal md:min-h-9">
              {scope.label}
            </Label>
          </div>
        ))}
      </fieldset>

      <p className="text-muted-foreground">{copy.always}</p>
      <p className="text-muted-foreground">
        {copy.duration}{" "}
        <a
          href={ROUTES.privacyPolicy}
          target="_blank"
          rel="noopener"
          className="underline underline-offset-3"
        >
          {t.exportData.privacyLink}
        </a>
      </p>

      {errorMessage && !fixed ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          disabled={isPending}
          focusableWhenDisabled
          className="data-disabled:opacity-50"
          onClick={() => {
            decide(true);
          }}
        >
          {copy.authorize}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          focusableWhenDisabled
          className="data-disabled:opacity-50"
          onClick={() => {
            decide(false);
          }}
        >
          {copy.refuse}
        </Button>
      </div>
    </div>
  );
}
