"use client";

import { useActionState, useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { PageHeader } from "@/ui/page-header";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";

import { acceptConsentAction, connectProviderAction, type AcceptConsentState } from "../actions";
import { CONSENT_SCOPE_VERSION } from "../consent-text";
import { MEU_PLUGGY_URL, PLUGGY_DASHBOARD_URL, t } from "../strings";
import { INSTITUTION_NAME_MAX_LENGTH } from "../validation";
import { ConsentCheckbox } from "./consent-checkbox";

type Step =
  { kind: "consent" } | { kind: "guide"; consentId: string } | { kind: "form"; consentId: string };

type Credentials = {
  clientId: string;
  clientSecret: string;
  providerItemId: string;
  institutionName: string;
};

const EMPTY_CREDENTIALS: Credentials = {
  clientId: "",
  clientSecret: "",
  providerItemId: "",
  institutionName: "",
};

const initialConsentState: AcceptConsentState = initialActionState;

function ConsentStep({ onAccepted }: { onAccepted: (consentId: string) => void }) {
  const [state, formAction, isPending] = useActionState(acceptConsentAction, initialConsentState);

  useEffect(() => {
    if (state.status === "accepted") {
      onAccepted(state.consentId);
    }
  }, [state, onAccepted]);

  return (
    <form action={formAction}>
      <PageHeader overline={t.consent.overline} title={t.consent.title} />
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-5 text-sm leading-relaxed">
          {t.consent.topics.map((topic) => (
            <section key={topic.heading} className="flex flex-col gap-2">
              <h2 className="section-header-title">{topic.heading}</h2>
              <p>{topic.body}</p>
              {topic.items ? (
                <ul className="flex list-disc flex-col gap-1 pl-5">
                  {topic.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {topic.closing ? <p>{topic.closing}</p> : null}
            </section>
          ))}
          <p className="text-muted-foreground text-xs">
            {interpolate(t.consent.version, "{version}", CONSENT_SCOPE_VERSION)}
          </p>
        </div>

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
  consentId,
  guideHref,
  credentials,
  onChange,
  onBack,
}: {
  consentId: string;
  guideHref: string;
  credentials: Credentials;
  onChange: (credentials: Credentials) => void;
  onBack: () => void;
}) {
  const [state, formAction, isPending] = useActionState(connectProviderAction, initialActionState);
  // Controlled: React resets an uncontrolled form after its action, even a
  // failed one.
  const field = (name: keyof Credentials) => ({
    id: name,
    name,
    value: credentials[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      onChange({ ...credentials, [name]: event.target.value });
    },
  });

  return (
    <form action={formAction}>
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

        {state.status === "error" ? (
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
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="providerItemId">{t.form.itemIdLabel}</Label>
          <Input
            {...field("providerItemId")}
            autoComplete="off"
            spellCheck={false}
            placeholder="00000000-0000-0000-0000-000000000000"
            required
          />
          <p className="text-muted-foreground text-xs">{t.form.itemIdHelp}</p>
        </div>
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

export function ConnectBankWizard({ guideHref }: { guideHref: string }) {
  const [step, setStep] = useState<Step>({ kind: "consent" });
  // Kept here so Back does not lose them. Memory only: the secret must never
  // reach browser storage.
  const [credentials, setCredentials] = useState(EMPTY_CREDENTIALS);

  switch (step.kind) {
    case "consent":
      return (
        <ConsentStep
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
          consentId={step.consentId}
          guideHref={guideHref}
          credentials={credentials}
          onChange={setCredentials}
          onBack={() => {
            setStep({ kind: "guide", consentId: step.consentId });
          }}
        />
      );
  }
}
