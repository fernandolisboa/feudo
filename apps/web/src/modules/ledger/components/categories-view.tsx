import { Badge } from "@/ui/badge";
import { SectionHeader } from "@/ui/section-header";
import { PaginatedTable } from "@/ui/paginated-table";
import { TableCell, TableHead, TableRow } from "@/ui/table";
import { interpolate } from "@/lib/interpolate";

import {
  changeSubcategoryKindAction,
  dismissFixedSuggestionAction,
  removeRuleAction,
} from "../actions";
import type { CategoriesPageProps, RuleRow } from "../categories-page-props";
import { t } from "../strings";
import { AddSubcategoryDialog } from "./add-subcategory-dialog";
import { FormActionButton } from "./form-action-button";
import { KindSelect } from "./kind-select";

const HEAD_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";

const RULES_PAGE_SIZE = 20;

function ruleLabel(rule: RuleRow): string {
  return rule.amountLabel === null ? rule.pattern : `${rule.pattern} · ${rule.amountLabel}`;
}

export function CategoriesView({
  householdId,
  categories,
  rules,
  suggestions,
}: CategoriesPageProps) {
  return (
    <>
      {suggestions.length > 0 ? (
        <section className="mb-8">
          <SectionHeader title={t.categoriesPage.suggestions.title} />
          <p className="text-muted-foreground mb-3 max-w-prose text-[13px]">
            {t.categoriesPage.suggestions.description}
          </p>
          <ul className="divide-line-soft divide-y">
            {suggestions.map((suggestion) => (
              <li
                key={suggestion.subcategoryValue}
                className="flex min-h-[var(--density-row)] flex-col items-start justify-center gap-2 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-0"
              >
                <span className="min-w-0">
                  {interpolate(
                    interpolate(
                      t.categoriesPage.suggestions.item,
                      "{subcategory}",
                      suggestion.subcategoryLabel,
                    ),
                    "{description}",
                    suggestion.description,
                  )}
                </span>
                <div className="-ml-2.5 flex flex-wrap items-start gap-1 sm:ml-0 sm:shrink-0 sm:flex-nowrap sm:[&_form>span]:w-0 sm:[&_form>span]:min-w-full">
                  <FormActionButton
                    action={changeSubcategoryKindAction}
                    fields={{
                      householdId,
                      subcategory: suggestion.subcategoryValue,
                      kind: "fixed",
                    }}
                    label={t.categoriesPage.suggestions.action}
                    ariaLabel={interpolate(
                      t.categoriesPage.suggestions.actionFor,
                      "{subcategory}",
                      suggestion.subcategoryLabel,
                    )}
                  />
                  <FormActionButton
                    action={dismissFixedSuggestionAction}
                    fields={{ householdId, subcategory: suggestion.subcategoryValue }}
                    label={t.categoriesPage.suggestions.dismiss}
                    ariaLabel={interpolate(
                      t.categoriesPage.suggestions.dismissFor,
                      "{subcategory}",
                      suggestion.subcategoryLabel,
                    )}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mb-8" data-tour="categories.rules">
        <SectionHeader title={t.categoriesPage.rulesTitle} />
        {rules.length === 0 ? (
          <p className="text-muted-foreground text-[13px]">{t.categoriesPage.rulesEmpty}</p>
        ) : (
          <PaginatedTable
            stackOnNarrow
            pageSize={RULES_PAGE_SIZE}
            labels={t.categoriesPage.ruleTable.pagination}
            header={
              <TableRow>
                <TableHead className={HEAD_CLASS}>{t.categoriesPage.ruleTable.pattern}</TableHead>
                <TableHead className={HEAD_CLASS}>{t.categoriesPage.ruleTable.direction}</TableHead>
                <TableHead className={HEAD_CLASS}>{t.categoriesPage.ruleTable.target}</TableHead>
                <TableHead>
                  <span className="sr-only">{t.categoriesPage.removeRule}</span>
                </TableHead>
              </TableRow>
            }
            rows={rules.map((rule) => (
              <TableRow key={rule.id} className="h-[var(--density-row)]">
                <TableCell card="title" className="font-mono text-[13px] tabular-nums">
                  {ruleLabel(rule)}
                  {rule.isGeneric ? (
                    <span className="text-muted-foreground ml-2 font-sans text-xs">
                      {t.categoriesPage.ruleTable.tooBroad}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell
                  label={t.categoriesPage.ruleTable.direction}
                  className="text-muted-foreground"
                >
                  {rule.appliesTo}
                </TableCell>
                <TableCell label={t.categoriesPage.ruleTable.target}>{rule.target}</TableCell>
                <TableCell card="actions" className="text-right">
                  <FormActionButton
                    action={removeRuleAction}
                    fields={{ ruleId: rule.id }}
                    label={t.categoriesPage.removeRule}
                    ariaLabel={interpolate(
                      t.categoriesPage.removeRuleFor,
                      "{pattern}",
                      ruleLabel(rule),
                    )}
                  />
                </TableCell>
              </TableRow>
            ))}
          />
        )}
      </section>

      <section>
        <SectionHeader
          title={t.categoriesPage.subcategoriesTitle}
          actions={
            <AddSubcategoryDialog
              householdId={householdId}
              categories={categories.map(({ categoryId, label }) => ({ categoryId, label }))}
            />
          }
        />
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          {categories.map((category, categoryIndex) => (
            <div key={category.categoryId}>
              <h3 className="font-heading border-line-soft border-b pb-1 text-[15px]">
                {category.label}
              </h3>
              <ul className="divide-line-soft divide-y">
                {category.subcategories.map((subcategory, subcategoryIndex) => (
                  <li
                    key={subcategory.value}
                    data-tour={
                      categoryIndex === 0 && subcategoryIndex === 0 ? "categories.kind" : undefined
                    }
                    className="flex min-h-[var(--density-row)] items-center justify-between gap-3"
                  >
                    <span className="flex items-center gap-2">
                      {subcategory.label}
                      {subcategory.defaultKind === null ? (
                        <Badge variant="outline">{t.categoriesPage.householdBadge}</Badge>
                      ) : null}
                    </span>
                    <KindSelect
                      householdId={householdId}
                      subcategoryValue={subcategory.value}
                      subcategoryLabel={subcategory.label}
                      kind={subcategory.kind}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
