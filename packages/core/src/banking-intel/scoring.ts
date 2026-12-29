import {
  accountTypeRequirementsOf,
  DEFAULT_ACCOUNT_TYPE_FILTER,
  resolveAccountTypeFilter,
  unmetAccountTypeRequirements,
  type AccountType,
  type AccountTypeFilter,
  type AccountTypeRequirement,
  type AccountTypeStatus,
  type StoredAccountTypeFilter,
} from "./account-types";
import { BANK_PROFILE_CRITERIA, type BankProfileCriterion } from "./criteria";
import { assertScorableWeights, type WeightLevels } from "./weights";

export const CANDIDATE_COUNT_MIN = 1;
export const CANDIDATE_COUNT_MAX = 5;
export const PRO_CON_MIN_DIFFERENCE_MIN = 5;
export const PRO_CON_MIN_DIFFERENCE_MAX = 30;
export const PRO_CON_MIN_DIFFERENCE_STEP = 5;

export const DEFAULT_CANDIDATE_COUNT = 3;
export const DEFAULT_PRO_CON_MIN_DIFFERENCE = 10;

export type ComparisonSettings = {
  candidateCount: number;
  proConMinDifference: number;
  accountTypeFilter: AccountTypeFilter;
};

export const DEFAULT_COMPARISON_SETTINGS: ComparisonSettings = {
  candidateCount: DEFAULT_CANDIDATE_COUNT,
  proConMinDifference: DEFAULT_PRO_CON_MIN_DIFFERENCE,
  accountTypeFilter: DEFAULT_ACCOUNT_TYPE_FILTER,
};

function isStep(value: number, step: number): boolean {
  return value % step === 0;
}

export function isValidCandidateCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= CANDIDATE_COUNT_MIN &&
    value <= CANDIDATE_COUNT_MAX
  );
}

export function isValidProConMinDifference(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= PRO_CON_MIN_DIFFERENCE_MIN &&
    value <= PRO_CON_MIN_DIFFERENCE_MAX &&
    isStep(value, PRO_CON_MIN_DIFFERENCE_STEP)
  );
}

export type StoredComparisonSettings = {
  candidateCount?: unknown;
  proConMinDifference?: unknown;
  accountTypeFilter?: StoredAccountTypeFilter;
};

// Stored settings are household data that may predate a field added to the
// product later, or simply never have been set: each field falls back to
// its own product default independently, the same policy as
// resolveCriteriaWeights.
export function resolveComparisonSettings(stored: StoredComparisonSettings): ComparisonSettings {
  return {
    candidateCount: isValidCandidateCount(stored.candidateCount)
      ? stored.candidateCount
      : DEFAULT_CANDIDATE_COUNT,
    proConMinDifference: isValidProConMinDifference(stored.proConMinDifference)
      ? stored.proConMinDifference
      : DEFAULT_PRO_CON_MIN_DIFFERENCE,
    accountTypeFilter: resolveAccountTypeFilter(stored.accountTypeFilter ?? {}),
  };
}

export type ScorableCriterionEntry =
  | { status: "scored"; score: number; reviewedAt: string }
  | { status: "insufficient-evidence"; reviewedAt: string };

export type ScorableBankProfile = {
  institutionId: string;
  criteria: Readonly<Record<BankProfileCriterion, ScorableCriterionEntry>>;
  accountTypes: Readonly<Record<AccountType, AccountTypeStatus>>;
};

export type BankScore = {
  institutionId: string;
  score: number | null;
  reviewedAt: string;
  missingEvidence: BankProfileCriterion[];
  unmetRequirements: AccountTypeRequirement[];
};

export type CriterionComparison = {
  criterion: BankProfileCriterion;
  candidateScore: number;
  baselineScore: number;
  baselineInstitutionId: string | null;
  difference: number;
};

export type ComparisonBaseline = "current" | "median";

export type BankCandidate = BankScore & {
  baseline: ComparisonBaseline;
  pros: CriterionComparison[];
  cons: CriterionComparison[];
};

export type BankComparison = {
  baseline: ComparisonBaseline;
  reviewed: BankScore[];
  current: BankScore[];
  candidates: BankCandidate[];
  noneMeetsRequirements: boolean;
};

type WeightedScore = {
  institutionId: string;
  score: number | null;
  reviewedAt: string;
  missingEvidence: BankProfileCriterion[];
  profile: ScorableBankProfile;
  weightedSum: number;
  evidencedWeight: number;
};

function oldestReview(profile: ScorableBankProfile): string {
  return BANK_PROFILE_CRITERIA.map((criterion) => profile.criteria[criterion].reviewedAt).reduce(
    (oldest, reviewedAt) => (reviewedAt < oldest ? reviewedAt : oldest),
  );
}

function roundedRatio(numerator: number, denominator: number): number {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

// A criterion without evidence is left out and the remaining weights are
// renormalised over what is evidenced, because ADR-0006 forbids standing in a
// guessed score; missingEvidence says which weighted criteria were dropped.
function weightedScore(profile: ScorableBankProfile, weights: WeightLevels): WeightedScore {
  let weightedSum = 0;
  let evidencedWeight = 0;
  const missingEvidence: BankProfileCriterion[] = [];
  for (const criterion of BANK_PROFILE_CRITERIA) {
    const weight = weights[criterion];
    if (weight === 0) continue;
    const entry = profile.criteria[criterion];
    if (entry.status === "scored") {
      weightedSum += weight * entry.score;
      evidencedWeight += weight;
    } else {
      missingEvidence.push(criterion);
    }
  }
  return {
    institutionId: profile.institutionId,
    score: evidencedWeight === 0 ? null : roundedRatio(weightedSum, evidencedWeight),
    reviewedAt: oldestReview(profile),
    missingEvidence,
    profile,
    weightedSum,
    evidencedWeight,
  };
}

// Compares the exact weighted means by cross-multiplication so that two
// scores that round to the same integer still rank by their real values.
function byScoreDescending(a: WeightedScore, b: WeightedScore): number {
  if (a.evidencedWeight === 0 || b.evidencedWeight === 0) {
    return (a.evidencedWeight === 0 ? 1 : 0) - (b.evidencedWeight === 0 ? 1 : 0);
  }
  return b.weightedSum * a.evidencedWeight - a.weightedSum * b.evidencedWeight;
}

function withoutInternals(
  score: WeightedScore,
  unmetRequirements: AccountTypeRequirement[],
): BankScore {
  const { institutionId, score: value, reviewedAt, missingEvidence } = score;
  return { institutionId, score: value, reviewedAt, missingEvidence, unmetRequirements };
}

function rankWeighted(
  profiles: readonly ScorableBankProfile[],
  weights: WeightLevels,
): WeightedScore[] {
  assertScorableWeights(weights);
  return profiles.map((profile) => weightedScore(profile, weights)).sort(byScoreDescending);
}

// Ties keep the input order: Array.prototype.sort is stable. No account-type
// filter applies here, so every bank meets its (empty) requirements.
export function rankBankProfiles(
  profiles: readonly ScorableBankProfile[],
  weights: WeightLevels,
): BankScore[] {
  return rankWeighted(profiles, weights).map((score) => withoutInternals(score, []));
}

type Baseline = { score: number; institutionId: string | null };

function scoreOf(profile: ScorableBankProfile, criterion: BankProfileCriterion): number | null {
  const entry = profile.criteria[criterion];
  return entry.status === "scored" ? entry.score : null;
}

function bestCurrent(
  current: readonly ScorableBankProfile[],
  criterion: BankProfileCriterion,
): Baseline | null {
  let best: Baseline | null = null;
  for (const profile of current) {
    const score = scoreOf(profile, criterion);
    if (score !== null && (best === null || score > best.score)) {
      best = { score, institutionId: profile.institutionId };
    }
  }
  return best;
}

// The lower median keeps the baseline an integer score some bank actually has.
function lowerMedian(
  profiles: readonly ScorableBankProfile[],
  criterion: BankProfileCriterion,
): Baseline | null {
  const scores = profiles
    .map((profile) => scoreOf(profile, criterion))
    .filter((score): score is number => score !== null)
    .sort((a, b) => a - b);
  const median = scores[Math.floor((scores.length - 1) / 2)];
  return median === undefined ? null : { score: median, institutionId: null };
}

// A candidate is set against the best of the household's other banks, never
// against itself; with no other, against the median bank.
function baselinesFor(
  candidate: ScorableBankProfile,
  currentProfiles: readonly ScorableBankProfile[],
  profiles: readonly ScorableBankProfile[],
): { baseline: ComparisonBaseline; baselines: ReadonlyMap<BankProfileCriterion, Baseline> } {
  const others = currentProfiles.filter(
    (profile) => profile.institutionId !== candidate.institutionId,
  );
  const baseline = others.length > 0 ? "current" : "median";
  const baselines = new Map<BankProfileCriterion, Baseline>();
  for (const criterion of BANK_PROFILE_CRITERIA) {
    const found =
      baseline === "current" ? bestCurrent(others, criterion) : lowerMedian(profiles, criterion);
    if (found !== null) baselines.set(criterion, found);
  }
  return { baseline, baselines };
}

function prosAndCons(
  candidate: ScorableBankProfile,
  baselines: ReadonlyMap<BankProfileCriterion, Baseline>,
  weights: WeightLevels,
  proConMinDifference: number,
): Pick<BankCandidate, "pros" | "cons"> {
  const comparisons: CriterionComparison[] = [];
  for (const criterion of BANK_PROFILE_CRITERIA) {
    const baseline = baselines.get(criterion);
    const candidateScore = scoreOf(candidate, criterion);
    if (weights[criterion] === 0 || baseline === undefined || candidateScore === null) continue;
    comparisons.push({
      criterion,
      candidateScore,
      baselineScore: baseline.score,
      baselineInstitutionId: baseline.institutionId,
      difference: candidateScore - baseline.score,
    });
  }
  const byWeightedGap = (a: CriterionComparison, b: CriterionComparison): number =>
    weights[b.criterion] * Math.abs(b.difference) - weights[a.criterion] * Math.abs(a.difference);
  return {
    pros: comparisons
      .filter((comparison) => comparison.difference >= proConMinDifference)
      .sort(byWeightedGap),
    cons: comparisons
      .filter((comparison) => comparison.difference <= -proConMinDifference)
      .sort(byWeightedGap),
  };
}

type Ranked = WeightedScore & { unmetRequirements: AccountTypeRequirement[] };

// Banks meeting every account-type requirement rank before banks that miss
// one or more, each group then ordered by score; a bank with no requirement
// set (the product default) meets it vacuously, which keeps this the same
// as plain score ordering when the household sets no requirement.
function byRequirementsThenScore(a: Ranked, b: Ranked): number {
  const aMisses = a.unmetRequirements.length > 0 ? 1 : 0;
  const bMisses = b.unmetRequirements.length > 0 ? 1 : 0;
  return aMisses - bMisses || byScoreDescending(a, b);
}

// The bank comparison of ADR-0006: every profiled institution in score
// order, banks that miss a required account type (a joint account always,
// plus what the household's filter adds) ranked after the ones that meet
// every requirement, and the top candidates among those that do, whether or
// not the household already uses them. noneMeetsRequirements is true only
// when no reviewed bank meets every requirement.
export function compareBanks(input: {
  profiles: readonly ScorableBankProfile[];
  levels: WeightLevels;
  currentInstitutionIds: readonly string[];
  settings: ComparisonSettings;
}): BankComparison {
  const { profiles, levels, settings } = input;
  const currentIds = new Set(input.currentInstitutionIds);
  const requirements = accountTypeRequirementsOf(settings.accountTypeFilter);
  const ranked: Ranked[] = rankWeighted(profiles, levels).map((score) => ({
    ...score,
    unmetRequirements: unmetAccountTypeRequirements(score.profile.accountTypes, requirements),
  }));
  const current = ranked.filter((score) => currentIds.has(score.institutionId));
  const currentProfiles = current.map((score) => score.profile);

  const candidates = ranked
    .filter((score) => score.score !== null && score.unmetRequirements.length === 0)
    .slice(0, settings.candidateCount)
    .map((score) => {
      const { baseline, baselines } = baselinesFor(score.profile, currentProfiles, profiles);
      return {
        ...withoutInternals(score, score.unmetRequirements),
        baseline,
        ...prosAndCons(score.profile, baselines, levels, settings.proConMinDifference),
      };
    });

  return {
    baseline: currentProfiles.length > 0 ? "current" : "median",
    reviewed: [...ranked]
      .sort(byRequirementsThenScore)
      .map((score) => withoutInternals(score, score.unmetRequirements)),
    current: current.map((score) => withoutInternals(score, score.unmetRequirements)),
    candidates,
    noneMeetsRequirements: ranked.every((score) => score.unmetRequirements.length > 0),
  };
}

// The banks a headline has to name together: every one that meets the
// requirements and shows the highest score, which is the rounded one.
export function topScoreLeaders(reviewed: readonly BankScore[]): BankScore[] {
  const eligible = reviewed.filter((score) => score.unmetRequirements.length === 0);
  const top = eligible.reduce<number | null>(
    (best, { score }) => (score !== null && (best === null || score > best) ? score : best),
    null,
  );
  return top === null ? [] : eligible.filter((score) => score.score === top);
}

// Standard competition ranking (1, 1, 1, 4) over the reviewed order, with the
// tie rule of topScoreLeaders.
export function competitionPlace(
  reviewed: readonly BankScore[],
  institutionId: string,
): number | null {
  const bank = reviewed.find((score) => score.institutionId === institutionId);
  if (bank === undefined || bank.score === null) return null;
  const meets = (score: BankScore): boolean => score.unmetRequirements.length === 0;
  return (
    1 + reviewed.findIndex((score) => score.score === bank.score && meets(score) === meets(bank))
  );
}
