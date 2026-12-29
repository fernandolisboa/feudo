"use client";

import { useState } from "react";
import type { AccountTypeFilter, RequirementLevel } from "@feudo/core";

import { SectionHeader } from "@/ui/section-header";
import { ToggleGroup, ToggleGroupItem } from "@/ui/toggle-group";
import { initialActionState } from "@/lib/action-state";
import { useActionInTransition } from "@/lib/use-action-in-transition";

import { updateAccountTypeFilterAction } from "../actions";
import { t } from "../strings";
import { useKeepFocus } from "./use-keep-focus";
import { accountTypeFilterFormEntries } from "../validation";

type FilterRowKey = keyof AccountTypeFilter;

function toFormData(filter: AccountTypeFilter): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(accountTypeFilterFormEntries(filter))) {
    formData.set(key, value);
  }
  return formData;
}

function LevelToggle({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: RequirementLevel;
  disabled: boolean;
  onChange: (value: RequirementLevel) => void;
}) {
  return (
    <ToggleGroup
      value={value}
      disabled={disabled}
      aria-label={label}
      onValueChange={(next) => {
        if (next === "optional" || next === "required") onChange(next);
      }}
    >
      <ToggleGroupItem value="optional">{t.accountTypes.levelOptional}</ToggleGroupItem>
      <ToggleGroupItem value="required">{t.accountTypes.levelRequired}</ToggleGroupItem>
    </ToggleGroup>
  );
}

const ROWS: { key: FilterRowKey; label: string; help: string }[] = [
  { key: "jointInvestment", ...t.accountTypes.filters.jointInvestment },
  { key: "mei", ...t.accountTypes.filters.mei },
];

// Saves on every change, like the criteria weights editor (CriteriaWeightsEditor):
// the server's props are the source of truth, and a draft the household is
// mid-change on is only ever derived from them, never kept across a prop
// change it did not cause itself.
export function AccountTypeFilterPanel({
  householdId,
  filter,
}: {
  householdId: string;
  filter: AccountTypeFilter;
}) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.failed);
  const [draft, setDraft] = useState<AccountTypeFilter | null>(null);
  const [lastFilter, setLastFilter] = useState(filter);
  if (filter !== lastFilter) {
    setLastFilter(filter);
    setDraft(null);
  }

  const [lastErrorMessage, setLastErrorMessage] = useState(errorMessage);
  if (errorMessage !== lastErrorMessage) {
    setLastErrorMessage(errorMessage);
    if (errorMessage !== null) setDraft(null);
  }

  const state = draft ?? filter;

  const trackFocus = useKeepFocus(isPending);

  function save(next: AccountTypeFilter) {
    setDraft(next);
    const formData = toFormData(next);
    formData.set("householdId", householdId);
    run(() => updateAccountTypeFilterAction(initialActionState, formData));
  }

  return (
    <section className="mb-6" onFocus={trackFocus}>
      <SectionHeader title={t.accountTypes.panelTitle} />
      <ul className="divide-border flex flex-col divide-y border-y">
        {ROWS.map((row) => (
          <li key={row.key} className="flex flex-col gap-2 py-2">
            <div className="flex min-h-[var(--density-row)] flex-col items-start justify-center gap-2 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="text-[14px]">{row.label}</span>
                <span className="text-muted-foreground text-[12px]">{row.help}</span>
              </div>
              <LevelToggle
                label={row.label}
                value={state[row.key]}
                disabled={isPending}
                onChange={(value) => {
                  save({ ...state, [row.key]: value });
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {errorMessage ? (
        <span role="alert" className="text-destructive mt-3 block text-[13px]">
          {errorMessage}
        </span>
      ) : null}
    </section>
  );
}

export function AccountTypeFilterReadOnly({ filter }: { filter: AccountTypeFilter }) {
  return (
    <section className="mb-6">
      <SectionHeader title={t.accountTypes.panelTitle} />
      <ul className="divide-border flex flex-col divide-y border-y">
        {ROWS.map((row) => (
          <li key={row.key} className="flex flex-col gap-1 py-2">
            <div className="flex min-h-[var(--density-row)] flex-col items-start justify-center gap-2 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="text-[14px]">{row.label}</span>
                <span className="text-muted-foreground text-[12px]">{row.help}</span>
              </div>
              <span className="text-[14px]">
                {filter[row.key] === "required"
                  ? t.accountTypes.levelRequired
                  : t.accountTypes.levelOptional}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground mt-3 text-[13px]">{t.accountTypes.readOnly}</p>
    </section>
  );
}
