"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { PageHeader } from "@/ui/page-header";
import { initialActionState } from "@/lib/action-state";
import { ROUTES } from "@/lib/routes";

import { acceptConsentAction, connectProviderAction, type AcceptConsentState } from "../actions";
import type { SyncFormState } from "../form-state";
import { MEU_PLUGGY_URL, PLUGGY_DASHBOARD_URL, t } from "../strings";
import {
  INSTITUTION_NAME_MAX_LENGTH,
  normalizeProviderItemId,
  type ConnectProviderFormInput,
} from "../validation";
import { catchRejectedRequest } from "./catch-rejected-request";
import { ConsentCheckbox } from "./consent-checkbox";
import { ConsentTopics } from "./consent-topics";
import { ItemIdField } from "./item-id-field";
import { ConfirmationCheckbox } from "./confirmation-checkbox";

type Step =
  { kind: "consent" } | { kind: "guide"; consentId: string } | { kind: "form"; consentId: string };

type ConnectionFormValues = Record<
  keyof Omit<ConnectProviderFormInput, "consentId" | "confirmation">,
  string
>;

const EMPTY_FORM_VALUES: ConnectionFormValues = {
  clientId: "",
  clientSecret: "",
  providerItemId: "",
  institutionName: "",
};

const connectProvider = catchRejectedRequest(connectProviderAction);

const initialConsentState: AcceptConsentState = initialActionState;

function ConsentStep({
  householdId,
  viewerId,
  onAccepted,
}: {
  householdId: string;
  viewerId: string;
  onAccepted: (consentId: string) => void;
}) {
  const [state, formAction, isPending] = useActionState(acceptConsentAction, initialConsentState);

  useEffect(() => {
    if (state.status === "accepted") {
      onAccepted(state.consentId);
    }
  }, [state, onAccepted]);

  return (
    <form action={formAction}>
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="viewerId" value={viewerId} />
      <PageHeader overline={t.consent.overline} title={t.consent.title} />
      <div className="flex flex-col gap-4">
        <ConsentTopics headingLevel="h2" />

        {state.status === "error" ? (
          <Alert variant="destructive">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}

        <ConsentCheckbox />

        <div className="flex justify-end">
          <Button type="submit" disabled={isPending}>
            {t.consent.continue}
          </Button>
        </div>
      </div>
    </form>
  );
}

function GuideStep({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  return (
    <div>
      <PageHeader overline={t.guide.overline} title={t.guide.title} />
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed">{t.guide.intro}</p>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed">
          {t.guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            render={<Link href={MEU_PLUGGY_URL} target="_blank" rel="noopener noreferrer" />}
          >
            {t.guide.link}
            <ExternalLink className="size-4" />
          </Button>
          <Button
            variant="outline"
            render={<Link href={PLUGGY_DASHBOARD_URL} target="_blank" rel="noopener noreferrer" />}
          >
            {t.guide.dashboardLink}
            <ExternalLink className="size-4" />
          </Button>
        </div>
        <div className="flex justify-between">
          <Button type="button" variant="ghost" onClick={onBack}>
            {t.guide.back}
          </Button>
          <Button type="button" onClick={onContinue}>
            {t.guide.continue}
          </Button>
        </div>
      </div>
    </div>
  );
}

function CredentialsStep({
  householdId,
  viewerId,
  consentId,
  guideHref,
  values,
  onChange,
  onBack,
}: {
  householdId: string;
  viewerId: string;
  consentId: string;
  guideHref: string;
  values: ConnectionFormValues;
  onChange: (values: ConnectionFormValues) => void;
  onBack: () => void;
}) {
  const [state, formAction, isPending] = useActionState<SyncFormState, FormData>(
    connectProvider,
    initialActionState,
  );
  const [isConfirmed, setIsConfirmed] = useState(false);
  const confirmable =
    state.status === "error" &&
    state.confirmable?.itemId === normalizeProviderItemId(values.providerItemId)
      ? state.confirmable
      : null;
  const savedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    savedRef.current?.focus();
  }, [state]);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const field = (name: keyof ConnectionFormValues) => ({
    id: name,
    name,
    value: values[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      onChange({ ...values, [name]: event.target.value });
    },
  });

  if (state.status === "success") {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageHeader overline={t.form.overline} title={t.wizard.title} />
        <Alert ref={savedRef} role="status" tabIndex={-1}>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
        <Button variant="outline" render={<Link href={ROUTES.accounts} />}>
          {t.form.accountsLink}
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction}>
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="viewerId" value={viewerId} />
      <input type="hidden" name="consentId" value={consentId} />
      <PageHeader overline={t.form.overline} title={t.form.title} />
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed">
          {t.form.intro}{" "}
          <Link
            href={guideHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.form.guideLink}
          </Link>
        </p>

        {state.status === "error" && !state.field ? (
          <Alert variant="destructive">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="clientId">{t.form.clientIdLabel}</Label>
          <Input {...field("clientId")} autoComplete="off" spellCheck={false} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="clientSecret">{t.form.clientSecretLabel}</Label>
          <Input
            {...field("clientSecret")}
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
          />
        </div>
        <ItemIdField
          id="providerItemId"
          label={t.form.itemIdLabel}
          value={values.providerItemId}
          onChange={(providerItemId) => {
            onChange({ ...values, providerItemId });
            setIsConfirmed(false);
          }}
          error={state.status === "error" && state.field ? state : null}
        />
        {confirmable ? (
          <ConfirmationCheckbox
            confirmation={confirmable.confirmation}
            checked={isConfirmed}
            onChange={setIsConfirmed}
          />
        ) : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="institutionName">{t.form.institutionNameLabel}</Label>
          <Input
            {...field("institutionName")}
            autoComplete="off"
            maxLength={INSTITUTION_NAME_MAX_LENGTH}
          />
          <p className="text-muted-foreground text-xs">{t.form.institutionNameHelp}</p>
        </div>

        <div className="flex justify-between">
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            {t.form.back}
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? t.form.submitting : t.form.submit}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ConnectBankWizard({
  householdId,
  viewerId,
  guideHref,
}: {
  householdId: string;
  viewerId: string;
  guideHref: string;
}) {
  const [step, setStep] = useState<Step>({ kind: "consent" });
  // Kept here so Back does not lose them. Memory only: the secret must never
  // reach browser storage.
  const [formValues, setFormValues] = useState(EMPTY_FORM_VALUES);

  const stepRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step.kind);

  useEffect(() => {
    if (shownStep.current === step.kind) {
      return;
    }
    shownStep.current = step.kind;
    window.scrollTo(0, 0);
    stepRef.current?.focus({ preventScroll: true });
  }, [step.kind]);

  return (
    <div ref={stepRef} tabIndex={-1} className="outline-none">
      {renderStep()}
    </div>
  );

  function renderStep() {
    switch (step.kind) {
      case "consent":
        return (
          <ConsentStep
            householdId={householdId}
            viewerId={viewerId}
            onAccepted={(consentId) => {
              setStep({ kind: "guide", consentId });
            }}
          />
        );
      case "guide":
        return (
          <GuideStep
            onBack={() => {
              setStep({ kind: "consent" });
            }}
            onContinue={() => {
              setStep({ kind: "form", consentId: step.consentId });
            }}
          />
        );
      case "form":
        return (
          <CredentialsStep
            householdId={householdId}
            viewerId={viewerId}
            consentId={step.consentId}
            guideHref={guideHref}
            values={formValues}
            onChange={setFormValues}
            onBack={() => {
              setStep({ kind: "guide", consentId: step.consentId });
            }}
          />
        );
    }
  }
}
