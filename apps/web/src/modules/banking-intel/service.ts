import {
  DEFAULT_COMPARISON_SETTINGS,
  DEFAULT_WEIGHT_LEVELS,
  resolveComparisonSettings,
  resolveCriteriaWeights,
  type AccountTypeFilter,
  type ComparisonSettings,
  type WeightLevels,
} from "@feudo/core";
import { matchInstitutionByLabel } from "@feudo/core/reference-data";

import type { HouseholdScope } from "@/modules/households";

import { errorName } from "@/lib/error-name";
import type { SimpleOutcome } from "@/lib/outcome";
import type { Database } from "@/platform/db/client";
import { referenceProfileOf } from "./bank-profiles";
import {
  createAccountTypeOverridesRepository,
  createCriteriaWeightsRepository,
  createCriterionOverridesRepository,
  listHouseholdInstitutionLabels,
  listHouseholdBalances,
} from "./repository";
import type { WeightsSave } from "./repository";
import type {
  AccountTypeOverrideForm,
  AccountTypeOverrideTarget,
  OverrideForm,
  OverrideTarget,
  StoredAccountTypeOverride,
  StoredOverride,
} from "./validation";

export type HouseholdComparisonSettings = {
  levels: WeightLevels;
  options: ComparisonSettings;
  isCustom: boolean;
};

export async function getHouseholdCriteriaWeights(
  scope: HouseholdScope,
  db: Database,
): Promise<HouseholdComparisonSettings> {
  const stored = await createCriteriaWeightsRepository(scope).get(db);
  switch (stored.status) {
    case "none":
      return {
        levels: DEFAULT_WEIGHT_LEVELS,
        options: DEFAULT_COMPARISON_SETTINGS,
        isCustom: false,
      };
    case "unreadable":
      console.warn("banking-intel: stored criteria weights failed validation; using defaults");
      return {
        levels: DEFAULT_WEIGHT_LEVELS,
        options: DEFAULT_COMPARISON_SETTINGS,
        isCustom: false,
      };
    case "found": {
      if (stored.options.status === "unreadable") {
        console.warn("banking-intel: stored comparison options failed validation; using defaults");
      } else if (stored.options.status === "found" && stored.options.droppedFields.length > 0) {
        console.warn(
          `banking-intel: dropped invalid comparison option fields: ${stored.options.droppedFields.join(", ")}`,
        );
      }
      const options = stored.options.status === "found" ? stored.options.value : {};
      const hasOwnWeights = Object.keys(stored.levels).length > 0;
      const hasOwnOptions =
        options.candidateCount !== undefined || options.proConMinDifference !== undefined;
      return {
        levels: resolveCriteriaWeights(stored.levels),
        options: resolveComparisonSettings(options),
        isCustom: hasOwnWeights || hasOwnOptions,
      };
    }
  }
}

export type SaveCriteriaWeightsOutcome = SimpleOutcome<"ok" | "failed">;

export async function setHouseholdCriteriaWeights(
  scope: HouseholdScope,
  settings: WeightsSave,
  db: Database,
): Promise<SaveCriteriaWeightsOutcome> {
  try {
    await createCriteriaWeightsRepository(scope).saveWeights(db, settings);
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: saving criteria weights failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

// Patches only options.accountTypeFilter in one statement (repository.ts,
// saveAccountTypeFilter): it never reads or rewrites the household's stored
// weights, so this can never revert a weights save made at the same time.
export async function setHouseholdAccountTypeFilter(
  scope: HouseholdScope,
  filter: AccountTypeFilter,
  db: Database,
): Promise<SaveCriteriaWeightsOutcome> {
  try {
    await createCriteriaWeightsRepository(scope).saveAccountTypeFilter(db, filter);
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: saving the account-type filter failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function resetHouseholdCriteriaWeights(
  scope: HouseholdScope,
  db: Database,
): Promise<SaveCriteriaWeightsOutcome> {
  try {
    await createCriteriaWeightsRepository(scope).resetWeights(db);
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: resetting criteria weights failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export type HouseholdInstitutions = {
  hasAccounts: boolean;
  institutionIds: string[];
  unrecognizedLabels: string[];
};

export async function getHouseholdInstitutions(
  scope: HouseholdScope,
  db: Database,
): Promise<HouseholdInstitutions> {
  const labels = await listHouseholdInstitutionLabels(db, scope);
  const institutionIds = new Set<string>();
  const unrecognizedLabels: string[] = [];
  for (const label of labels) {
    const id = matchInstitutionByLabel(label);
    if (id === null) {
      unrecognizedLabels.push(label);
    } else {
      institutionIds.add(id);
    }
  }
  return {
    hasAccounts: labels.length > 0,
    institutionIds: [...institutionIds],
    unrecognizedLabels,
  };
}

export type HouseholdSavings = {
  totalCentavos: number;
  accountCount: number;
  byInstitution: ReadonlyMap<string, number>;
};

export type HouseholdBalances = { savings: HouseholdSavings; checkingCentavos: number };

// A connection whose label matches no institution counts in the totals only.
export async function getHouseholdBalances(
  scope: HouseholdScope,
  db: Database,
): Promise<HouseholdBalances> {
  const balances = await listHouseholdBalances(db, scope);
  const byInstitution = new Map<string, number>();
  let totalCentavos = 0;
  let accountCount = 0;
  let checkingCentavos = 0;
  for (const { institutionName, accountType, balanceCentavos } of balances) {
    if (accountType === "checking") {
      checkingCentavos += balanceCentavos;
      continue;
    }
    totalCentavos += balanceCentavos;
    accountCount += 1;
    const id = matchInstitutionByLabel(institutionName);
    if (id !== null) byInstitution.set(id, (byInstitution.get(id) ?? 0) + balanceCentavos);
  }
  return { savings: { totalCentavos, accountCount, byInstitution }, checkingCentavos };
}

export async function getHouseholdOverrides(
  scope: HouseholdScope,
  db: Database,
): Promise<StoredOverride[]> {
  const { overrides, skipped } = await createCriterionOverridesRepository(scope).list(db);
  if (skipped > 0) {
    console.warn(`banking-intel: skipped ${String(skipped)} unreadable criterion overrides`);
  }
  return overrides;
}

export type OverrideWriteOutcome = SimpleOutcome<"ok" | "failed">;

// The reference date an override answers to is the review the page showed,
// capped at the shipped data's current one: a tab left open across a
// reference update, or a forged date, can never silence a review the
// household has not seen.
function baseReviewedAtFor(target: OverrideTarget, seenReviewedAt: string): string | null {
  const current = referenceProfileOf(target.institutionId)?.criteria[target.criterion].reviewedAt;
  if (current === undefined) return null;
  return seenReviewedAt < current ? seenReviewedAt : current;
}

export async function saveCriterionOverride(
  scope: HouseholdScope,
  form: OverrideForm,
  db: Database,
): Promise<OverrideWriteOutcome> {
  const baseReviewedAt = baseReviewedAtFor(form, form.seenReviewedAt);
  if (baseReviewedAt === null) return { status: "failed" };
  try {
    await createCriterionOverridesRepository(scope).save(db, {
      institutionId: form.institutionId,
      criterion: form.criterion,
      score: form.score,
      note: form.note,
      sourceUrl: form.sourceUrl,
      baseReviewedAt,
    });
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: saving a criterion override failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function removeCriterionOverride(
  scope: HouseholdScope,
  target: OverrideTarget,
  db: Database,
): Promise<OverrideWriteOutcome> {
  try {
    await createCriterionOverridesRepository(scope).remove(db, target);
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: removing a criterion override failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function keepCriterionOverride(
  scope: HouseholdScope,
  target: OverrideTarget,
  seenReviewedAt: string,
  db: Database,
): Promise<OverrideWriteOutcome> {
  const baseReviewedAt = baseReviewedAtFor(target, seenReviewedAt);
  if (baseReviewedAt === null) return { status: "failed" };
  try {
    const found = await createCriterionOverridesRepository(scope).rebase(
      db,
      target,
      baseReviewedAt,
    );
    return { status: found ? "ok" : "failed" };
  } catch (error) {
    console.warn(`banking-intel: keeping a criterion override failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function getHouseholdAccountTypeOverrides(
  scope: HouseholdScope,
  db: Database,
): Promise<StoredAccountTypeOverride[]> {
  const { overrides, skipped } = await createAccountTypeOverridesRepository(scope).list(db);
  if (skipped > 0) {
    console.warn(`banking-intel: skipped ${String(skipped)} unreadable account-type corrections`);
  }
  return overrides;
}

// The reference date an account-type correction answers to follows the same
// rule as a criterion override's (baseReviewedAtFor above).
function baseReviewedAtForAccountType(
  target: AccountTypeOverrideTarget,
  seenReviewedAt: string,
): string | null {
  const current = referenceProfileOf(target.institutionId)?.accountTypes[target.accountType]
    .reviewedAt;
  if (current === undefined) return null;
  return seenReviewedAt < current ? seenReviewedAt : current;
}

export async function saveAccountTypeOverride(
  scope: HouseholdScope,
  form: AccountTypeOverrideForm,
  db: Database,
): Promise<OverrideWriteOutcome> {
  const baseReviewedAt = baseReviewedAtForAccountType(form, form.seenReviewedAt);
  if (baseReviewedAt === null) return { status: "failed" };
  try {
    await createAccountTypeOverridesRepository(scope).save(db, {
      institutionId: form.institutionId,
      accountType: form.accountType,
      offered: form.offered,
      note: form.note,
      sourceUrl: form.sourceUrl,
      baseReviewedAt,
    });
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: saving an account-type correction failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function removeAccountTypeOverride(
  scope: HouseholdScope,
  target: AccountTypeOverrideTarget,
  db: Database,
): Promise<OverrideWriteOutcome> {
  try {
    await createAccountTypeOverridesRepository(scope).remove(db, target);
    return { status: "ok" };
  } catch (error) {
    console.warn(`banking-intel: removing an account-type correction failed (${errorName(error)})`);
    return { status: "failed" };
  }
}

export async function keepAccountTypeOverride(
  scope: HouseholdScope,
  target: AccountTypeOverrideTarget,
  seenReviewedAt: string,
  db: Database,
): Promise<OverrideWriteOutcome> {
  const baseReviewedAt = baseReviewedAtForAccountType(target, seenReviewedAt);
  if (baseReviewedAt === null) return { status: "failed" };
  try {
    const found = await createAccountTypeOverridesRepository(scope).rebase(
      db,
      target,
      baseReviewedAt,
    );
    return { status: found ? "ok" : "failed" };
  } catch (error) {
    console.warn(`banking-intel: keeping an account-type correction failed (${errorName(error)})`);
    return { status: "failed" };
  }
}
