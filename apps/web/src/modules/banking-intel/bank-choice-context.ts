import {
  BANK_PROFILE_CRITERIA,
  type AnalysisFact,
  type BankComparison,
  type BankOption,
  type BankScore,
  type ScorableBankProfile,
} from "@feudo/core";

import type { HouseholdScope } from "@/modules/households";

import { interpolate, interpolateAll } from "@/lib/interpolate";
import { getDb } from "@/platform/db/client";
import type { StatTileView } from "@/ui/stat-tile";

import { institutionName, isInUse } from "./bank-identity";
import { referenceProfileOf } from "./bank-profiles";
import {
  annualCostCentavos,
  loadHouseholdFigures,
  money,
  monthSpanLabel,
  packageLabel,
  savingsTile,
  spendTile,
  waiverViews,
  type HouseholdFigures,
} from "./card-cost-view";
import {
  banksComparisonView,
  criterionLabel,
  loadHouseholdBankComparison,
  type BanksComparisonView,
  accountTypeRequirementsLabel,
} from "./page-props";
import { t } from "./strings";
import type { StoredAccountTypeOverride } from "./validation";

export type BankChoiceContext = {
  options: BankOption[];
  banksInUse: BankOption[];
  facts: AnalysisFact[];
  headline: string;
  profileTiles: [StatTileView, StatTileView, StatTileView, StatTileView];
  hasAccounts: boolean;
  unrecognizedNotice: string | null;
};

export type BankChoiceFactsSource = Pick<
  BanksComparisonView,
  "weights" | "accountTypeFilter" | "accountTypeFilterSummary" | "reviewed"
> & {
  comparison: BankComparison;
  profiles: readonly ScorableBankProfile[];
  accountTypeOverrides: readonly StoredAccountTypeOverride[];
  figures: HouseholdFigures;
};

function factKey(institutionId: string): string {
  return institutionId.replaceAll("-", "_");
}

function eligible(comparison: BankComparison): BankScore[] {
  return comparison.reviewed.filter((score) => score.unmetRequirements.length === 0);
}

function bankOption({ institutionId }: BankScore): BankOption {
  return { id: institutionId, name: institutionName(institutionId) };
}

// One fact per bank: a joined list grows past the contract's value limit.
function perBankFacts(
  reviewed: BankChoiceFactsSource["reviewed"],
  group: "unmet" | "corrections",
  label: string,
  value: (row: BankChoiceFactsSource["reviewed"][number]) => string | null,
): AnalysisFact[] {
  return reviewed.flatMap((row) => {
    const text = value(row);
    return text === null
      ? []
      : [
          {
            key: `banks.${group}.${factKey(row.institutionId)}`,
            label: interpolate(label, "{bank}", row.name),
            value: text,
          },
        ];
  });
}

function householdFacts({
  weights,
  accountTypeFilter,
  accountTypeFilterSummary,
  reviewed,
}: BankChoiceFactsSource): AnalysisFact[] {
  const strings = t.analysisFacts;
  const facts: AnalysisFact[] = [
    {
      key: "banks.weights",
      label: strings.weights,
      value: weights
        .map((weight) =>
          interpolateAll(strings.weight, {
            criterion: weight.label,
            level: weight.levelLabel,
            share: String(weight.share),
          }),
        )
        .join("; "),
    },
    {
      key: "banks.account_type_filter",
      label: strings.accountTypeFilter,
      value: accountTypeRequirementsLabel(accountTypeFilter),
    },
    {
      key: "banks.account_type_matches",
      label: strings.accountTypeMatches,
      value: accountTypeFilterSummary,
    },
  ];
  facts.push(
    ...perBankFacts(reviewed, "unmet", strings.unmetRequirements, (row) => row.unmetLabel),
    ...perBankFacts(reviewed, "corrections", strings.corrections, (row) => row.overriddenLabel),
  );
  return facts;
}

function profileFacts(figures: HouseholdFigures) {
  const { income, cardSpend, savings, checkingCentavos } = figures;
  const strings = t.analysisFacts;
  const average = (value: HouseholdFigures["income"], none: string) =>
    value === null
      ? figures.hasCompleteMonth
        ? none
        : strings.noCompleteMonth
      : interpolateAll(strings.average, {
          amount: money(value.averageCentavos),
          months: monthSpanLabel(value.monthsUsed),
        });
  return [
    {
      key: "profile.average_income",
      label: strings.averageIncome,
      value: average(income, strings.noIncomeInMonths),
    },
    {
      key: "profile.average_card_spend",
      label: strings.averageCardSpend,
      value: average(cardSpend, strings.noCardSpendInMonths),
    },
    {
      key: "profile.saved",
      label: strings.saved,
      value: interpolateAll(strings.savedValue, {
        amount: money(savings.totalCentavos),
        accounts: savingsTile(savings).meta ?? "",
      }),
    },
    { key: "profile.checking", label: strings.checking, value: money(checkingCentavos) },
  ];
}

// The ordinal place, not the shared one the screens show: a stored reading is
// marked stale when this text changes.
function factPosition(comparison: BankComparison, institutionId: string): string {
  const index = comparison.reviewed.findIndex((score) => score.institutionId === institutionId);
  return interpolate(t.candidates.rank, "{rank}", String(index + 1));
}

function scoreValue(source: BankChoiceFactsSource, score: BankScore): string {
  const strings = t.analysisFacts;
  return [
    ...(score.score === null
      ? [strings.noScore]
      : [
          interpolate(strings.score, "{score}", String(score.score)),
          interpolateAll(strings.position, {
            position: factPosition(source.comparison, score.institutionId),
            count: String(source.comparison.reviewed.length),
          }),
        ]),
  ].join(" · ");
}

function criteriaValue(source: BankChoiceFactsSource, institutionId: string): string {
  const profile = source.profiles.find((entry) => entry.institutionId === institutionId);
  return BANK_PROFILE_CRITERIA.map((criterion) => {
    const entry = profile?.criteria[criterion];
    return entry?.status === "scored"
      ? interpolateAll(t.analysisFacts.criterion, {
          criterion: criterionLabel(criterion),
          score: String(entry.score),
        })
      : interpolate(t.analysisFacts.criterionUnknown, "{criterion}", criterionLabel(criterion));
  }).join("; ");
}

// The household's correction replaces the reference account, summary included,
// and its free-text note stays out.
function jointValue(source: BankChoiceFactsSource, institutionId: string): string {
  const corrected = source.accountTypeOverrides.some(
    (override) => override.institutionId === institutionId && override.accountType === "joint",
  );
  const reference = referenceProfileOf(institutionId)?.accountTypes.joint;
  if (corrected || reference === undefined) return t.analysisFacts.jointCorrected;
  return reference.conditionPtBr === undefined
    ? reference.summaryPtBr
    : interpolateAll(t.analysisFacts.jointCondition, {
        condition: reference.conditionPtBr,
        summary: reference.summaryPtBr,
      });
}

function cardFacts(
  institutionId: string,
  figures: HouseholdFigures,
): { card: string; cost: string; waivers: string; package: string } {
  const strings = t.analysisFacts;
  const pricing = referenceProfileOf(institutionId)?.pricing;
  if (pricing === undefined) {
    const unknown = strings.notSurveyed;
    return { card: unknown, cost: unknown, waivers: unknown, package: unknown };
  }
  const cost = annualCostCentavos(institutionId, pricing, figures);
  const { name, notePtBr, annualFeeCentavos } = pricing.card;
  const waivers = waiverViews(institutionId, pricing, figures).map((waiver) => {
    const text = waiver.applies
      ? interpolate(strings.waiverApplies, "{text}", waiver.text)
      : waiver.text;
    return waiver.note === null
      ? text
      : interpolateAll(strings.waiverNote, { text, note: waiver.note });
  });
  return {
    card:
      notePtBr === undefined
        ? name
        : interpolateAll(strings.cardNote, { card: name, note: notePtBr }),
    cost:
      cost === null
        ? strings.cardCostNoSpend
        : cost === annualFeeCentavos
          ? interpolate(strings.cardCost, "{amount}", money(cost))
          : interpolateAll(strings.cardCostFull, {
              amount: money(cost),
              full: money(annualFeeCentavos),
            }),
    waivers: waivers.length === 0 ? strings.noWaivers : waivers.join("; "),
    package:
      pricing.basicPackageNotePtBr === undefined
        ? packageLabel(pricing)
        : interpolateAll(strings.packageNote, {
            fee: packageLabel(pricing),
            note: pricing.basicPackageNotePtBr,
          }),
  };
}

function optionFacts(source: BankChoiceFactsSource, score: BankScore): AnalysisFact[] {
  const strings = t.analysisFacts;
  const { institutionId } = score;
  const bank = institutionName(institutionId);
  const card = cardFacts(institutionId, source.figures);
  const fact = (key: string, label: string, value: string): AnalysisFact => ({
    key: `banks.option.${factKey(institutionId)}.${key}`,
    label: interpolate(label, "{bank}", bank),
    value,
  });
  return [
    fact("score", strings.scoreLabel, scoreValue(source, score)),
    fact(
      "in_use",
      strings.inUseLabel,
      isInUse(source.comparison, institutionId) ? strings.inUse : strings.notInUse,
    ),
    fact("criteria", strings.criteriaLabel, criteriaValue(source, institutionId)),
    fact("joint", strings.jointLabel, jointValue(source, institutionId)),
    fact("card", strings.cardLabel, card.card),
    fact("card_cost", strings.cardCostLabel, card.cost),
    fact("waivers", strings.waiversLabel, card.waivers),
    fact("package", strings.packageLabel, card.package),
  ];
}

// The analyst sees every bank it may choose, plus what the household uses today
// and could not be chosen. Nothing a member typed goes in (ADR-0004).
export function bankChoiceFacts(source: BankChoiceFactsSource): AnalysisFact[] {
  const options = eligible(source.comparison);
  const optionIds = new Set(options.map((score) => score.institutionId));
  return [
    ...householdFacts(source),
    ...profileFacts(source.figures),
    ...options.flatMap((score) => optionFacts(source, score)),
    ...source.comparison.current
      .filter((score) => !optionIds.has(score.institutionId))
      .map((score) => ({
        key: `banks.current.${factKey(score.institutionId)}`,
        label: interpolate(
          t.analysisFacts.currentLabel,
          "{bank}",
          institutionName(score.institutionId),
        ),
        value: [
          scoreValue(source, score),
          t.analysisFacts.inUse,
          criteriaValue(source, score.institutionId),
        ].join(" · "),
      })),
  ];
}

function profileTiles(figures: HouseholdFigures): BankChoiceContext["profileTiles"] {
  const { income, cardSpend, savings, checkingCentavos, hasCompleteMonth } = figures;
  const noIncome = hasCompleteMonth ? t.analysisFacts.noIncomeInMonths : t.cardCost.spend.noMonth;
  return [
    {
      label: t.choice.incomeTile,
      value: income === null ? t.cardCost.unknown : money(income.averageCentavos),
      meta: income === null ? noIncome : monthSpanLabel(income.monthsUsed),
    },
    { ...spendTile(cardSpend, hasCompleteMonth), label: t.choice.cardSpendTile },
    { ...savingsTile(savings), label: t.choice.savedTile },
    {
      label: t.choice.checkingTile,
      value: money(checkingCentavos),
      meta: t.choice.checkingMeta,
    },
  ];
}

// Everything the bank choice rests on, for the screen and the analyst alike.
// It records no access: its caller does (ADR-0008).
export async function getBankChoiceContext(
  scope: HouseholdScope,
  now: Date,
): Promise<BankChoiceContext> {
  const loaded = await loadHouseholdBankComparison(scope, now);
  const view = banksComparisonView(loaded, false);
  const figures = await loadHouseholdFigures(getDb(), scope, {
    now,
    timeZone: loaded.timeZone,
    analysisStart: loaded.analysisStart,
  });
  const { comparison, profiles, accountTypeOverrides } = loaded;
  return {
    options: eligible(comparison).map(bankOption),
    banksInUse: comparison.current.map(bankOption),
    facts: bankChoiceFacts({
      weights: view.weights,
      accountTypeFilter: view.accountTypeFilter,
      accountTypeFilterSummary: view.accountTypeFilterSummary,
      reviewed: view.reviewed,
      comparison,
      profiles,
      accountTypeOverrides,
      figures,
    }),
    headline: view.headline,
    profileTiles: profileTiles(figures),
    hasAccounts: view.hasAccounts,
    unrecognizedNotice: view.unrecognizedNotice,
  };
}
