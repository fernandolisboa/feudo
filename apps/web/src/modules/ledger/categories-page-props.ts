import {
  formatMoney,
  isTooBroadRule,
  orderRules,
  parseYearMonth,
  shiftYearMonth,
  suggestFixedSubcategories,
  yearMonthDayRange,
  yearMonthOf,
  type IsoDateRange,
  type RecurringInput,
  type YearMonth,
} from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import { getDb } from "@/platform/db/client";
import type { HouseholdSession } from "@/modules/households";
import { DEFAULT_TIME_ZONE, getHouseholdSettings, householdScope } from "@/modules/households";

import { createCategorizationRepository } from "./categorization-repository";
import { readHouseholdLedger } from "./ledger-read";
import { encodeSubcategoryRef } from "./subcategory-ref";
import { t } from "./strings";
import { buildTaxonomyView, type CategoryView } from "./taxonomy-view";

export type RuleRow = {
  id: string;
  pattern: string;
  amountLabel: string | null;
  appliesTo: string;
  target: string;
  isGeneric: boolean;
};

export type FixedSuggestionRow = {
  subcategoryValue: string;
  subcategoryLabel: string;
  description: string;
};

export type CategoriesPageProps = {
  householdId: string;
  categories: CategoryView[];
  rules: RuleRow[];
  suggestions: FixedSuggestionRow[];
};

const RECURRING_MONTHS = 3;

// Recurring detection looks only at complete months, so a bill that has not
// come in yet this month cannot break a streak that is still running. The
// audit write (ADR-0008, #27) happens only after the read below succeeds,
// not concurrently with it: a failed read records nothing, and a failed
// write still fails this call.
export async function getCategoriesPageProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<CategoriesPageProps> {
  const props = await buildCategoriesPageProps(session, now);
  await recordFinancialDataAccess(session, "categories");
  return props;
}

async function buildCategoriesPageProps(
  session: HouseholdSession,
  now: Date,
): Promise<CategoriesPageProps> {
  const db = getDb();
  const scope = householdScope(session);

  const settings = await getHouseholdSettings(scope, db);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const currentMonth = yearMonthOf(now, timeZone);
  const months: YearMonth[] = Array.from({ length: RECURRING_MONTHS }, (_, index) =>
    shiftYearMonth(currentMonth, index - RECURRING_MONTHS),
  );
  const range: IsoDateRange = {
    from: yearMonthDayRange(months[0] ?? currentMonth).from,
    to: yearMonthDayRange(months[months.length - 1] ?? currentMonth).to,
  };
  const { kinds, rules, rows } = await readHouseholdLedger(db, scope, range, null, {
    timeZone,
    analysisStart: settings?.analysisStart ?? null,
  });
  const taxonomy = buildTaxonomyView(kinds);
  const dismissed = new Set(
    (await createCategorizationRepository(scope).listFixedSuggestionDismissals(db)).map(
      encodeSubcategoryRef,
    ),
  );

  // row.kind, not taxonomy.kindOf(row.categorization.subcategory): an
  // internal transfer's kind is always "transfer" (design contract's #16),
  // whatever kind override the household set on the subcategory it landed
  // on, so only resolveLedger's own answer (already applied by
  // readHouseholdLedger) can be trusted to keep it out of a fixed-cost
  // suggestion.
  const recurringInputs = rows.flatMap((row): RecurringInput[] => {
    if (!row.counted || !row.categorization || row.kind === null) {
      return [];
    }
    return [
      {
        yearMonth: parseYearMonth(row.date.slice(0, 7)),
        description: row.description,
        type: row.type,
        amountCentavos: row.amountCentavos,
        subcategory: row.categorization.subcategory,
        kind: row.kind,
      },
    ];
  });

  return {
    householdId: session.householdId,
    categories: taxonomy.categories,
    rules: orderRules(rules).flatMap((rule): RuleRow[] => {
      const target = taxonomy.labelOf(rule.subcategory);
      if (!target) {
        return [];
      }
      return [
        {
          id: rule.id,
          pattern: rule.pattern,
          amountLabel: rule.amount === null ? null : formatMoney(rule.amount),
          appliesTo: t.categoriesPage.ruleTable[rule.direction ?? "any"],
          target: `${target.categoryLabel} · ${target.label}`,
          isGeneric: isTooBroadRule(rule),
        },
      ];
    }),
    suggestions: suggestFixedSubcategories(recurringInputs, months).flatMap(
      (suggestion): FixedSuggestionRow[] => {
        const label = taxonomy.labelOf(suggestion.subcategory);
        const subcategoryValue = encodeSubcategoryRef(suggestion.subcategory);
        if (!label || dismissed.has(subcategoryValue)) {
          return [];
        }
        return [
          {
            subcategoryValue,
            subcategoryLabel: label.label,
            description: suggestion.description,
          },
        ];
      },
    ),
  };
}
