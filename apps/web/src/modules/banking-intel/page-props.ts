import {
  accountTypeRequirementsOf,
  applyAccountTypeOverrides,
  applyScoreOverrides,
  BANK_PROFILE_CRITERIA,
  compareBanks,
  criterionShares,
  localDateOf,
  referenceRevisedSinceOverride,
  topScoreLeaders,
  type AccountType,
  type AccountTypeFilter,
  type AccountTypeRequirement,
  type AccountTypeStatus,
  type BankCandidate,
  type BankComparison,
  type BankProfileCriterion,
  type BankScore,
  type CriterionComparison,
  type CriterionNumericWeight,
  type ScorableBankProfile,
  type WeightLevels,
} from "@feudo/core";
import { isStale } from "@feudo/core/reference-data";

import { recordFinancialDataAccess } from "@/modules/audit";
import {
  canManageHouseholdSettings,
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  getViewerRole,
  householdScope,
  type HouseholdScope,
  type HouseholdSession,
} from "@/modules/households";

import { formatIsoDate } from "@/lib/format-date";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { getDb } from "@/platform/db/client";
import { BANK_PROFILES, referenceProfileOf, scorableProfiles } from "./bank-profiles";
import {
  buildCardCostView,
  cardCostLine,
  loadHouseholdFigures,
  type CardCostView,
} from "./card-cost-view";
import { bankHref, institutionName, isInUse } from "./bank-identity";
import { levelLabel } from "./level-label";
import {
  getHouseholdAccountTypeOverrides,
  getHouseholdCriteriaWeights,
  getHouseholdInstitutions,
  getHouseholdOverrides,
  type HouseholdComparisonSettings,
  type HouseholdInstitutions,
} from "./service";
import { t } from "./strings";
import type { StoredAccountTypeOverride, StoredOverride } from "./validation";

export type CriterionWeightView = {
  criterion: BankProfileCriterion;
  label: string;
  help: string;
  level: CriterionNumericWeight;
  levelLabel: string;
  share: number;
};

export type ComparisonOptionsView = {
  candidateCount: number;
  proConMinDifference: number;
};

export type ReviewView = { label: string; stale: boolean };

export type CurrentBankRow = {
  institutionId: string;
  name: string;
  scoreLabel: string;
  review: ReviewView;
};

export type ReviewedBankRow = {
  institutionId: string;
  href: string;
  positionLabel: string;
  name: string;
  tags: string[];
  overriddenLabel: string | null;
  unmetLabel: string | null;
  offeredTypesLine: string | null;
  score: number | null;
  scoreLabel: string;
  review: ReviewView;
};

export type CandidateView = {
  institutionId: string;
  href: string;
  rankLabel: string;
  name: string;
  inUse: boolean;
  score: number | null;
  scoreLabel: string;
  review: ReviewView;
  pros: string[];
  cons: string[];
  emptyPros: string;
  emptyCons: string;
  missingEvidence: string | null;
};

export type BanksComparisonView = {
  headline: string;
  banksHeadline: string;
  criteriaHeadline: string;
  emptyCandidates: string | null;
  canManage: boolean;
  weightsAreCustom: boolean;
  weights: CriterionWeightView[];
  options: ComparisonOptionsView;
  accountTypeFilter: AccountTypeFilter;
  accountTypeFilterSummary: string;
  hasAccounts: boolean;
  currentRows: CurrentBankRow[];
  baselineNotice: string | null;
  unrecognizedNotice: string | null;
  overridesNotice: string | null;
  candidates: CandidateView[];
  reviewed: ReviewedBankRow[];
};

export type PageCandidateView = CandidateView & { cardCostLine: string | null };

export type BanksPageProps = Pick<
  BanksComparisonView,
  | "headline"
  | "emptyCandidates"
  | "accountTypeFilterSummary"
  | "hasAccounts"
  | "baselineNotice"
  | "unrecognizedNotice"
  | "overridesNotice"
  | "reviewed"
> & {
  candidates: PageCandidateView[];
  cardCost: CardCostView;
};

export type CriteriaPageProps = Pick<
  BanksComparisonView,
  | "headline"
  | "canManage"
  | "weightsAreCustom"
  | "weights"
  | "options"
  | "accountTypeFilter"
  | "accountTypeFilterSummary"
> & { householdId: string };

export function criterionLabel(criterion: BankProfileCriterion): string {
  return t.criteria[criterion].label;
}

export function accountTypeLabel(type: AccountType): string {
  return t.accountTypes.types[type].label;
}

function accountTypeShortLabel(type: AccountType): string {
  return t.accountTypes.types[type].shortLabel;
}

export function requirementLabel(requirement: AccountTypeRequirement): string {
  return t.accountTypes.requirementLabel[requirement];
}

export function scoreLabel(score: number | null): string {
  return score === null ? t.candidates.noScore : String(score);
}

export function reviewView(reviewedAt: string, today: string): ReviewView {
  return {
    label: interpolate(t.candidates.reviewedAt, "{date}", formatIsoDate(reviewedAt)),
    stale: isStale(reviewedAt, today),
  };
}

function comparisonLine(item: CriterionComparison): string {
  return interpolateAll(t.candidates.comparison, {
    criterion: criterionLabel(item.criterion),
    candidate: String(item.candidateScore),
    baseline: String(item.baselineScore),
    bank:
      item.baselineInstitutionId === null
        ? t.candidates.median
        : institutionName(item.baselineInstitutionId),
  });
}

export function weightViews(levels: WeightLevels): CriterionWeightView[] {
  const shares = criterionShares(levels);
  return BANK_PROFILE_CRITERIA.map((criterion) => {
    const level = levels[criterion];
    return {
      criterion,
      label: t.criteria[criterion].label,
      help: t.criteria[criterion].help,
      level,
      levelLabel: levelLabel(level),
      share: shares[criterion],
    };
  });
}

export function unmetLabel(unmetRequirements: readonly AccountTypeRequirement[]): string | null {
  return unmetRequirements.length === 0
    ? null
    : interpolate(
        t.reviewed.unmet,
        "{types}",
        unmetRequirements.map((requirement) => t.accountTypes.unmetLabel[requirement]).join(", "),
      );
}

// Brazilian Portuguese list grammar: a comma between every item but the
// last, "e" only before the last one ("A, B e C"), not "e" repeated between
// every pair.
function joinWithAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  const rest = items.slice(0, -1).join(", ");
  const last = items[items.length - 1] ?? "";
  return `${rest} ${t.accountTypes.summary.and} ${last}`;
}

// The joint account every bank must have, plus what the household's filter
// requires, in plain words, for the sentence above the candidates ("6 dos 13
// bancos avaliados têm conta conjunta e conta MEI.") and the analyst's facts.
export function accountTypeFilterSummary(
  filter: AccountTypeFilter,
  total: number,
  meeting: number,
): string {
  const template =
    meeting === 0
      ? t.accountTypes.summary.none
      : meeting === 1
        ? t.accountTypes.summary.one
        : t.accountTypes.summary.many;
  return interpolateAll(template, {
    meeting: String(meeting),
    total: String(total),
    types: accountTypeRequirementsLabel(filter),
  });
}

export function accountTypeRequirementsLabel(filter: AccountTypeFilter): string {
  return joinWithAnd(accountTypeRequirementsOf(filter).map(requirementLabel));
}

type AccountTypeStatusEntry = { status: AccountTypeStatus; conditionPtBr?: string };
type AccountTypeStatusMap = Readonly<Record<AccountType, AccountTypeStatusEntry>>;

// The reference account types with the household's own corrections already
// applied, for the short "what it offers" line on the reviewed table. A
// correction carries no condition, so the reference one is dropped with it.
export function householdAccountTypes(
  institutionId: string,
  profiles: readonly ScorableBankProfile[],
  overrides: readonly StoredAccountTypeOverride[],
): AccountTypeStatusMap | null {
  const reference = referenceProfileOf(institutionId);
  const corrected = profiles.find((profile) => profile.institutionId === institutionId);
  if (reference === undefined || corrected === undefined) return null;
  const correctedTypes = new Set(
    overrides
      .filter((override) => override.institutionId === institutionId)
      .map((override) => override.accountType),
  );
  return Object.fromEntries(
    (Object.keys(reference.accountTypes) as AccountType[]).map((type) => [
      type,
      {
        status: corrected.accountTypes[type],
        conditionPtBr: correctedTypes.has(type)
          ? undefined
          : reference.accountTypes[type].conditionPtBr,
      },
    ]),
  ) as AccountTypeStatusMap;
}

export function offeredAccountTypesLine(statuses: AccountTypeStatusMap | null): string | null {
  if (statuses === null) return null;
  const parts = (Object.keys(statuses) as AccountType[])
    .filter((type) => statuses[type].status === "offered")
    .map((type) => {
      const condition = statuses[type].conditionPtBr;
      const label = accountTypeShortLabel(type);
      return condition ? `${label} (${condition})` : label;
    });
  return parts.length === 0 ? null : parts.join(" · ");
}

function currentRow(score: BankScore, today: string): CurrentBankRow {
  return {
    institutionId: score.institutionId,
    name: institutionName(score.institutionId),
    scoreLabel: scoreLabel(score.score),
    review: reviewView(score.reviewedAt, today),
  };
}

export function positionLabel(comparison: BankComparison, institutionId: string): string {
  const index = comparison.reviewed.findIndex((score) => score.institutionId === institutionId);
  const score = comparison.reviewed[index];
  return score === undefined || score.score === null
    ? t.reviewed.noPosition
    : interpolate(t.candidates.rank, "{rank}", String(index + 1));
}

export function bankTags(comparison: BankComparison, institutionId: string): string[] {
  const isCandidate = comparison.candidates.some((score) => score.institutionId === institutionId);
  return [
    ...(isInUse(comparison, institutionId) ? [t.reviewed.current] : []),
    ...(isCandidate ? [t.reviewed.candidate] : []),
  ];
}

function correctedItemsLabel(
  criteria: readonly string[] | undefined,
  types: readonly string[] | undefined,
): string | null {
  const items = [...(criteria ?? []), ...(types ?? [])];
  return items.length === 0
    ? null
    : interpolate(t.reviewed.overridden, "{items}", items.join(", "));
}

function reviewedRows(
  comparison: BankComparison,
  overrides: readonly StoredOverride[],
  accountTypeOverrides: readonly StoredAccountTypeOverride[],
  profiles: readonly ScorableBankProfile[],
  today: string,
): ReviewedBankRow[] {
  const correctedCriteria = new Map<string, string[]>();
  for (const override of overrides) {
    const labels = correctedCriteria.get(override.institutionId) ?? [];
    correctedCriteria.set(override.institutionId, [...labels, criterionLabel(override.criterion)]);
  }
  const correctedTypes = new Map<string, string[]>();
  for (const override of accountTypeOverrides) {
    const labels = correctedTypes.get(override.institutionId) ?? [];
    correctedTypes.set(override.institutionId, [...labels, accountTypeLabel(override.accountType)]);
  }
  return comparison.reviewed.map((score) => ({
    institutionId: score.institutionId,
    href: bankHref(score.institutionId),
    positionLabel: positionLabel(comparison, score.institutionId),
    name: institutionName(score.institutionId),
    tags: bankTags(comparison, score.institutionId),
    overriddenLabel: correctedItemsLabel(
      correctedCriteria.get(score.institutionId),
      correctedTypes.get(score.institutionId),
    ),
    unmetLabel: unmetLabel(score.unmetRequirements),
    offeredTypesLine: offeredAccountTypesLine(
      householdAccountTypes(score.institutionId, profiles, accountTypeOverrides),
    ),
    score: score.score,
    scoreLabel: scoreLabel(score.score),
    review: reviewView(score.reviewedAt, today),
  }));
}

function candidateView(
  candidate: BankCandidate,
  index: number,
  inUse: boolean,
  proConMinDifference: number,
  today: string,
): CandidateView {
  const { baseline } = candidate;
  const threshold = String(proConMinDifference);
  return {
    institutionId: candidate.institutionId,
    href: bankHref(candidate.institutionId),
    rankLabel: interpolate(t.candidates.rank, "{rank}", String(index + 1)),
    name: institutionName(candidate.institutionId),
    inUse,
    score: candidate.score,
    scoreLabel: scoreLabel(candidate.score),
    review: reviewView(candidate.reviewedAt, today),
    pros: candidate.pros.map(comparisonLine),
    cons: candidate.cons.map(comparisonLine),
    emptyPros: interpolate(
      baseline === "current" ? t.candidates.noPros : t.candidates.noProsMedian,
      "{threshold}",
      threshold,
    ),
    emptyCons: interpolate(
      baseline === "current" ? t.candidates.noCons : t.candidates.noConsMedian,
      "{threshold}",
      threshold,
    ),
    missingEvidence:
      candidate.missingEvidence.length === 0
        ? null
        : interpolate(
            t.candidates.missingEvidence,
            "{criteria}",
            candidate.missingEvidence.map(criterionLabel).join(", "),
          ),
  };
}

const HEAVIEST_CRITERIA_NAMED_MAX = 3;
const HEADLINE_BANKS_NAMED_MAX = 3;

function criteriaHeadline(weights: readonly CriterionWeightView[]): string {
  const heaviest = Math.max(...weights.map((weight) => weight.level));
  const names = weights
    .filter((weight) => weight.level === heaviest)
    .map((weight) => weight.label.toLocaleLowerCase("pt-BR"));
  return names.length > HEAVIEST_CRITERIA_NAMED_MAX
    ? t.headline.criteriaEven
    : interpolate(t.headline.heaviest, "{criteria}", joinWithAnd(names));
}

function banksHeadline(comparison: BankComparison, filter: AccountTypeFilter): string {
  if (comparison.noneMeetsRequirements) return t.headline.noneMeetsRequirements;
  const leaders = topScoreLeaders(comparison.reviewed).map((score) =>
    institutionName(score.institutionId),
  );
  const [best] = leaders;
  if (best === undefined) return t.headline.noCandidate;
  const types = accountTypeRequirementsLabel(filter);
  if (leaders.length > HEADLINE_BANKS_NAMED_MAX) {
    return interpolateAll(t.headline.tiedTopCount, { types, count: String(leaders.length) });
  }
  return leaders.length > 1
    ? interpolateAll(t.headline.tiedTop, { types, banks: joinWithAnd(leaders) })
    : interpolateAll(t.headline.topScore, { types, bank: best });
}

// The home page's title while there is no bank choice.
function homeHeadline(comparison: BankComparison): string {
  if (comparison.noneMeetsRequirements) return t.headline.noneMeetsRequirements;
  const leaders = topScoreLeaders(comparison.reviewed).map((score) =>
    institutionName(score.institutionId),
  );
  const [best] = leaders;
  if (best === undefined) return t.headline.noCandidate;
  if (leaders.length > HEADLINE_BANKS_NAMED_MAX) {
    return interpolate(t.headline.candidateTiedCount, "{count}", String(leaders.length));
  }
  return leaders.length > 1
    ? interpolate(t.headline.candidateTied, "{banks}", joinWithAnd(leaders))
    : interpolate(t.headline.candidate, "{bank}", best);
}

function emptyCandidates(comparison: BankComparison): string | null {
  if (comparison.candidates.length > 0) return null;
  return comparison.noneMeetsRequirements ? t.candidates.emptyNoneMeets : t.candidates.emptyNoScore;
}

// Everything the Bancos page renders. The ranking, the scores, every pro and
// con and the card costs come from packages/core over the shipped profiles and
// the household's own settings and figures (ADR-0006); this only turns them
// into text. The access is recorded only after the reads succeeded (ADR-0008).
export async function getBanksPageProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<BanksPageProps> {
  const db = getDb();
  const viewerRole = await getViewerRole(session, db);
  const scope = householdScope(session);
  const loaded = await loadHouseholdBankComparison(scope, now);
  const view = banksComparisonView(loaded, canManageHouseholdSettings(viewerRole));
  const figures = await loadHouseholdFigures(db, scope, {
    now,
    timeZone: loaded.timeZone,
    analysisStart: loaded.analysisStart,
  });
  await recordFinancialDataAccess(session, "banks");
  const {
    banksHeadline: headline,
    emptyCandidates: noCandidatesNotice,
    accountTypeFilterSummary,
    hasAccounts,
    baselineNotice,
    unrecognizedNotice,
    overridesNotice,
    reviewed,
  } = view;
  return {
    headline,
    emptyCandidates: noCandidatesNotice,
    accountTypeFilterSummary,
    hasAccounts,
    baselineNotice,
    unrecognizedNotice,
    overridesNotice,
    reviewed,
    candidates: view.candidates.map((candidate) => ({
      ...candidate,
      cardCostLine: cardCostLine(candidate.institutionId, figures),
    })),
    cardCost: buildCardCostView(loaded.comparison, figures),
  };
}

// What the Critérios page renders: the same comparison, so a changed weight
// shows its effect on the headline, without the card figures it has no use for.
export async function getCriteriaPageProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<CriteriaPageProps> {
  const viewerRole = await getViewerRole(session, getDb());
  const loaded = await loadHouseholdBankComparison(householdScope(session), now);
  const {
    criteriaHeadline: headline,
    canManage,
    weightsAreCustom,
    weights,
    options,
    accountTypeFilter,
    accountTypeFilterSummary,
  } = banksComparisonView(loaded, canManageHouseholdSettings(viewerRole));
  await recordFinancialDataAccess(session, "banks");
  return {
    householdId: session.householdId,
    headline,
    canManage,
    weightsAreCustom,
    weights,
    options,
    accountTypeFilter,
    accountTypeFilterSummary,
  };
}

function outdatedOverrides(overrides: readonly StoredOverride[]): StoredOverride[] {
  return overrides.filter((override) => {
    const reviewedAt = referenceProfileOf(override.institutionId)?.criteria[override.criterion]
      .reviewedAt;
    return (
      reviewedAt !== undefined && referenceRevisedSinceOverride(reviewedAt, override.baseReviewedAt)
    );
  });
}

function outdatedAccountTypeOverrides(
  overrides: readonly StoredAccountTypeOverride[],
): StoredAccountTypeOverride[] {
  return overrides.filter((override) => {
    const reviewedAt = referenceProfileOf(override.institutionId)?.accountTypes[
      override.accountType
    ].reviewedAt;
    return (
      reviewedAt !== undefined && referenceRevisedSinceOverride(reviewedAt, override.baseReviewedAt)
    );
  });
}

function overridesNotice(
  overrides: readonly StoredOverride[],
  accountTypeOverrides: readonly StoredAccountTypeOverride[],
): string | null {
  const outdated = outdatedOverrides(overrides);
  const outdatedTypes = outdatedAccountTypeOverrides(accountTypeOverrides);
  const total = outdated.length + outdatedTypes.length;
  if (total === 0) return null;
  const banks = [
    ...new Set([
      ...outdated.map((override) => institutionName(override.institutionId)),
      ...outdatedTypes.map((override) => institutionName(override.institutionId)),
    ]),
  ];
  return total === 1
    ? interpolate(t.overridesNotice.one, "{banks}", banks.join(", "))
    : interpolateAll(t.overridesNotice.many, { count: String(total), banks: banks.join(", ") });
}

export type HouseholdBankComparison = {
  today: string;
  timeZone: string;
  analysisStart: string | null;
  stored: HouseholdComparisonSettings;
  institutions: HouseholdInstitutions;
  overrides: StoredOverride[];
  accountTypeOverrides: StoredAccountTypeOverride[];
  profiles: readonly ScorableBankProfile[];
  comparison: BankComparison;
};

// The household's comparison runs over the shipped profiles with its own
// corrections applied (ADR-0006), so the Bancos page, a bank's own page and
// the analyst's facts all see the same scores and account-type statuses.
export async function loadHouseholdBankComparison(
  scope: HouseholdScope,
  now: Date,
): Promise<HouseholdBankComparison> {
  const db = getDb();
  const [settings, stored, institutions, overrides, accountTypeOverrides] = await Promise.all([
    getHouseholdSettings(scope, db),
    getHouseholdCriteriaWeights(scope, db),
    getHouseholdInstitutions(scope, db),
    getHouseholdOverrides(scope, db),
    getHouseholdAccountTypeOverrides(scope, db),
  ]);
  const profiles = applyAccountTypeOverrides(
    applyScoreOverrides(scorableProfiles(BANK_PROFILES), overrides),
    accountTypeOverrides.map((override) => ({
      institutionId: override.institutionId,
      accountType: override.accountType,
      offered: override.offered,
    })),
  );
  const comparison = compareBanks({
    profiles,
    levels: stored.levels,
    currentInstitutionIds: institutions.institutionIds,
    settings: stored.options,
  });
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  return {
    today: localDateOf(now, timeZone),
    timeZone,
    analysisStart: settings?.analysisStart ?? null,
    stored,
    institutions,
    overrides,
    accountTypeOverrides,
    profiles,
    comparison,
  };
}

export function banksComparisonView(
  loaded: HouseholdBankComparison,
  canManage: boolean,
): BanksComparisonView {
  const { today, stored, institutions, overrides, accountTypeOverrides, profiles, comparison } =
    loaded;
  const meeting = comparison.reviewed.filter(
    (score) => score.unmetRequirements.length === 0,
  ).length;

  const weights = weightViews(stored.levels);
  return {
    banksHeadline: banksHeadline(comparison, stored.options.accountTypeFilter),
    criteriaHeadline: criteriaHeadline(weights),
    emptyCandidates: emptyCandidates(comparison),
    headline: homeHeadline(comparison),
    canManage,
    weightsAreCustom: stored.isCustom,
    weights,
    options: {
      candidateCount: stored.options.candidateCount,
      proConMinDifference: stored.options.proConMinDifference,
    },
    accountTypeFilter: stored.options.accountTypeFilter,
    accountTypeFilterSummary: accountTypeFilterSummary(
      stored.options.accountTypeFilter,
      comparison.reviewed.length,
      meeting,
    ),
    hasAccounts: institutions.hasAccounts,
    currentRows: comparison.current.map((score) => currentRow(score, today)),
    baselineNotice:
      comparison.baseline === "current"
        ? null
        : institutions.hasAccounts
          ? t.current.noneRecognized
          : t.current.noAccounts,
    unrecognizedNotice:
      institutions.unrecognizedLabels.length === 0
        ? null
        : interpolate(
            t.current.unrecognized,
            "{labels}",
            institutions.unrecognizedLabels.join(", "),
          ),
    overridesNotice: overridesNotice(overrides, accountTypeOverrides),
    candidates: comparison.candidates.map((candidate, index) =>
      candidateView(
        candidate,
        index,
        isInUse(comparison, candidate.institutionId),
        stored.options.proConMinDifference,
        today,
      ),
    ),
    reviewed: reviewedRows(comparison, overrides, accountTypeOverrides, profiles, today),
  };
}
