import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { interpolate } from "@/lib/interpolate";

import type { CriteriaPageProps } from "../page-props";
import { t } from "../strings";
import { AccountTypeFilterPanel, AccountTypeFilterReadOnly } from "./account-type-filter-panel";
import { CriteriaWeightsEditor } from "./criteria-weights-editor";

function WeightsSection({
  householdId,
  canManage,
  weightsAreCustom,
  weights,
  options,
}: Pick<
  CriteriaPageProps,
  "householdId" | "canManage" | "weightsAreCustom" | "weights" | "options"
>) {
  return (
    <section className="mb-8">
      <SectionHeader
        title={t.weights.title}
        actions={
          <span className="text-muted-foreground text-[12px]">
            {weightsAreCustom ? t.weights.custom : t.weights.defaults}
          </span>
        }
      />
      {canManage ? (
        <CriteriaWeightsEditor
          householdId={householdId}
          weights={weights}
          options={options}
          weightsAreCustom={weightsAreCustom}
        />
      ) : (
        <>
          <ul className="divide-border flex flex-col divide-y border-y">
            {weights.map((entry) => (
              <li key={entry.criterion} className="flex flex-col gap-1 py-2">
                <div className="flex min-h-[var(--density-row)] flex-col justify-center gap-2 sm:grid sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[14px]">{entry.label}</span>
                    <span className="text-muted-foreground text-[12px]">{entry.help}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:contents">
                    <span className="text-muted-foreground text-[12px] tabular-nums">
                      {interpolate(t.weights.share, "{share}", String(entry.share))}
                    </span>
                    <span className="text-[14px]">{entry.levelLabel}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-3 text-[13px]">{t.weights.readOnly}</p>
        </>
      )}
    </section>
  );
}

export function CriteriaView({
  householdId,
  headline,
  accountTypeFilterSummary,
  accountTypeFilter,
  canManage,
  weightsAreCustom,
  weights,
  options,
}: CriteriaPageProps) {
  return (
    <>
      <PageHeader overline={t.overline} title={headline} />

      <p className="text-muted-foreground mb-6 text-[13px]">{accountTypeFilterSummary}</p>

      <div className="mb-8">
        {canManage ? (
          <AccountTypeFilterPanel householdId={householdId} filter={accountTypeFilter} />
        ) : (
          <AccountTypeFilterReadOnly filter={accountTypeFilter} />
        )}
      </div>
      <WeightsSection
        householdId={householdId}
        canManage={canManage}
        weightsAreCustom={weightsAreCustom}
        weights={weights}
        options={options}
      />
      <p className="text-muted-foreground max-w-[68ch] text-[12px]">{t.method}</p>
    </>
  );
}
