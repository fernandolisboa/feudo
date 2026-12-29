"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { initialActionState } from "@/lib/action-state";
import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { submitKeepingFields } from "@/lib/submit-keeping-fields";
import { useActionInTransition } from "@/lib/use-action-in-transition";
import { useDialogHeldWhilePending, useHoldDialog } from "@/lib/use-dialog-held-while-pending";

import { removeAiKeyAction, saveAiSettingsAction } from "../actions";
import { AI_FAMILIES } from "../ai-client";
import type { AiSettingsSectionProps } from "../page-props";
import { t } from "../strings";

const FAMILY_ITEMS = AI_FAMILIES.map((family) => ({
  value: family,
  label: t.aiSettings.familyNames[family],
}));

function CurrentKeyLine({ hasKey, apiKeyLast4 }: { hasKey: boolean; apiKeyLast4: string | null }) {
  return (
    <p className="text-sm">
      {hasKey && apiKeyLast4 !== null
        ? interpolate(t.aiSettings.currentKey, "{last4}", apiKeyLast4)
        : t.aiSettings.noKey}
    </p>
  );
}

function Description() {
  return (
    <p className="text-muted-foreground max-w-prose text-sm">
      {t.aiSettings.description} {t.aiSettings.sends}{" "}
      <Link
        href={ROUTES.privacyPolicy}
        className="text-brand hover:text-brand-hover underline underline-offset-4"
      >
        {t.aiSettings.privacyLink}
      </Link>
    </p>
  );
}

function RemoveKeyDialog({ householdId }: { householdId: string }) {
  const { open, setOpen, onOpenChange, holdWhile } = useDialogHeldWhilePending();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {t.aiSettings.removeAction}
      </DialogTrigger>
      <DialogContent>
        <RemoveKeyBody householdId={householdId} onOpenChange={setOpen} holdWhile={holdWhile} />
      </DialogContent>
    </Dialog>
  );
}

function RemoveKeyBody({
  householdId,
  onOpenChange,
  holdWhile,
}: {
  householdId: string;
  onOpenChange: (open: boolean) => void;
  holdWhile: (isPending: boolean) => void;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.aiSettings.outcomes.failed);
  const copy = t.aiSettings.removeDialog;

  useHoldDialog(holdWhile, isPending);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          {copy.cancel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={() => {
            run(async () => {
              const result = await removeAiKeyAction(householdId);
              if (result.status === "success") {
                onOpenChange(false);
              }
              return result;
            });
          }}
        >
          {copy.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}

function FamilySelect({
  id,
  name,
  defaultValue,
}: {
  id: string;
  name: string;
  defaultValue: string;
}) {
  return (
    <Select name={name} items={FAMILY_ITEMS} defaultValue={defaultValue}>
      <SelectTrigger id={id} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FAMILY_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// Every member sees the current key state and families (read below); only
// owner/admin get the form that can change them. The key itself never comes
// back from the server (page-props only ever reads its last 4 characters),
// so there is nothing to prefill here: a blank field submitted means "keep
// the current key" (validation.ts).
export function AiSettingsSection(props: AiSettingsSectionProps) {
  const [state, formAction, isPending] = useActionState(saveAiSettingsAction, initialActionState);

  const formRef = useRef<HTMLFormElement>(null);

  // The key is a secret: it stays typed after an error, never after a save.
  useEffect(() => {
    if (state.status === "success") {
      const key = formRef.current?.elements.namedItem("apiKey");
      if (key instanceof HTMLInputElement) {
        key.value = "";
      }
    }
  }, [state]);

  if (props.status === "unavailable") {
    return (
      <div className="flex flex-col gap-2">
        <Description />
        <p className="text-sm">{t.aiSettings.providerUnavailable}</p>
        <dl className="flex flex-col gap-1 text-sm">
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.monthlyFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[props.monthlyFamily]}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.onDemandFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[props.onDemandFamily]}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.categorySuggestionFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[props.categorySuggestionFamily]}</dd>
          </div>
        </dl>
      </div>
    );
  }

  const {
    householdId,
    canManage,
    hasKey,
    apiKeyLast4,
    monthlyFamily,
    onDemandFamily,
    categorySuggestionFamily,
  } = props;

  if (!canManage) {
    return (
      <div className="flex flex-col gap-2">
        <Description />
        <CurrentKeyLine hasKey={hasKey} apiKeyLast4={apiKeyLast4} />
        <dl className="flex flex-col gap-1 text-sm">
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.monthlyFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[monthlyFamily]}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.onDemandFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[onDemandFamily]}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{t.aiSettings.categorySuggestionFamilyLabel}</dt>
            <dd>{t.aiSettings.familyNames[categorySuggestionFamily]}</dd>
          </div>
        </dl>
        <p className="text-muted-foreground text-xs">{t.aiSettings.viewerNote}</p>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={submitKeepingFields(formAction)}
      className="flex max-w-prose flex-col gap-4"
    >
      <input type="hidden" name="householdId" value={householdId} />
      <Description />

      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
      {state.status === "success" ? (
        <p className="text-muted-foreground text-sm" role="status">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <CurrentKeyLine hasKey={hasKey} apiKeyLast4={apiKeyLast4} />
        <Label htmlFor="ai-settings-key">{t.aiSettings.keyLabel}</Label>
        <Input
          id="ai-settings-key"
          name="apiKey"
          type="password"
          autoComplete="off"
          placeholder={t.aiSettings.keyPlaceholder}
        />
        <p className="text-muted-foreground text-xs">{t.aiSettings.keyHelp}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ai-settings-monthly-family">{t.aiSettings.monthlyFamilyLabel}</Label>
        <FamilySelect
          id="ai-settings-monthly-family"
          name="monthlyFamily"
          defaultValue={monthlyFamily}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ai-settings-on-demand-family">{t.aiSettings.onDemandFamilyLabel}</Label>
        <FamilySelect
          id="ai-settings-on-demand-family"
          name="onDemandFamily"
          defaultValue={onDemandFamily}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ai-settings-category-suggestion-family">
          {t.aiSettings.categorySuggestionFamilyLabel}
        </Label>
        <FamilySelect
          id="ai-settings-category-suggestion-family"
          name="categorySuggestionFamily"
          defaultValue={categorySuggestionFamily}
        />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {t.aiSettings.save}
        </Button>
        {hasKey ? <RemoveKeyDialog householdId={householdId} /> : null}
      </div>
    </form>
  );
}
