export const ACCOUNT_TYPES = ["joint", "shared", "jointInvestment", "mei"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

// ADR-0006 amendment 2026-10-16: whether a bank offers an account type is a
// yes/no fact, never a guessed quality score. not-found means no source
// either way, and never satisfies a household's filter.
export type AccountTypeStatus = "offered" | "not-offered" | "not-found";

export type RequirementLevel = "optional" | "required";

// Household data: a filter on top of the reference account types, stored in
// bank_criteria_weights.options alongside the weights. The joint account is
// not part of it: it is always required (ADR-0006 amendment 2026-12-27).
export type AccountTypeFilter = {
  jointInvestment: RequirementLevel;
  mei: RequirementLevel;
};

export const DEFAULT_ACCOUNT_TYPE_FILTER: AccountTypeFilter = {
  jointInvestment: "optional",
  mei: "optional",
};

export type AccountTypeRequirement = "joint" | "jointInvestment" | "mei";

function isValidRequirementLevel(value: unknown): value is RequirementLevel {
  return value === "optional" || value === "required";
}

export type StoredAccountTypeFilter = Partial<Record<keyof AccountTypeFilter, unknown>>;

// Stored data may predate a field added to the product later, or never have
// been set: each field falls back to its own product default independently,
// the same policy as resolveComparisonSettings.
export function resolveAccountTypeFilter(stored: StoredAccountTypeFilter): AccountTypeFilter {
  return {
    jointInvestment: isValidRequirementLevel(stored.jointInvestment)
      ? stored.jointInvestment
      : DEFAULT_ACCOUNT_TYPE_FILTER.jointInvestment,
    mei: isValidRequirementLevel(stored.mei) ? stored.mei : DEFAULT_ACCOUNT_TYPE_FILTER.mei,
  };
}

export function accountTypeRequirementsOf(filter: AccountTypeFilter): AccountTypeRequirement[] {
  const requirements: AccountTypeRequirement[] = ["joint"];
  if (filter.jointInvestment === "required") requirements.push("jointInvestment");
  if (filter.mei === "required") requirements.push("mei");
  return requirements;
}

function meetsRequirement(
  statuses: Readonly<Record<AccountType, AccountTypeStatus>>,
  requirement: AccountTypeRequirement,
): boolean {
  switch (requirement) {
    case "joint":
      return statuses.joint === "offered";
    case "jointInvestment":
      return statuses.jointInvestment === "offered";
    case "mei":
      return statuses.mei === "offered";
  }
}

// Which of the given requirements a bank's account-type statuses fail to
// meet; only "offered" counts, never "not-found" (ADR-0006: never guess).
export function unmetAccountTypeRequirements(
  statuses: Readonly<Record<AccountType, AccountTypeStatus>>,
  requirements: readonly AccountTypeRequirement[],
): AccountTypeRequirement[] {
  return requirements.filter((requirement) => !meetsRequirement(statuses, requirement));
}
