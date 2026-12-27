import { describe, expect, it } from "vitest";

import {
  ACCOUNT_TYPES,
  accountTypeRequirementsOf,
  DEFAULT_ACCOUNT_TYPE_FILTER,
  resolveAccountTypeFilter,
  unmetAccountTypeRequirements,
  type AccountType,
  type AccountTypeFilter,
  type AccountTypeStatus,
  type StoredAccountTypeFilter,
} from "./account-types";

function statuses(
  overrides: Partial<Record<AccountType, AccountTypeStatus>>,
): Record<AccountType, AccountTypeStatus> {
  return {
    joint: "not-found",
    shared: "not-found",
    jointInvestment: "not-found",
    mei: "not-found",
    ...overrides,
  };
}

describe("account types", () => {
  it("lists the four account types once each", () => {
    expect(new Set(ACCOUNT_TYPES).size).toBe(4);
    expect(ACCOUNT_TYPES).toEqual(["joint", "shared", "jointInvestment", "mei"]);
  });
});

describe("DEFAULT_ACCOUNT_TYPE_FILTER", () => {
  it("makes every account type the household can filter on optional", () => {
    expect(DEFAULT_ACCOUNT_TYPE_FILTER).toEqual({
      jointInvestment: "optional",
      mei: "optional",
    });
  });
});

describe("resolveAccountTypeFilter", () => {
  it("falls back to every default when nothing is stored", () => {
    expect(resolveAccountTypeFilter({})).toEqual(DEFAULT_ACCOUNT_TYPE_FILTER);
  });

  it("keeps a valid stored field and falls back per field otherwise", () => {
    expect(resolveAccountTypeFilter({ jointInvestment: "required", mei: "bogus" })).toEqual({
      jointInvestment: "required",
      mei: "optional",
    });
  });

  it("ignores the retired jointBanking and jointOnly keys", () => {
    const stored = { jointBanking: "required", jointOnly: true } as StoredAccountTypeFilter;

    expect(resolveAccountTypeFilter(stored)).toEqual(DEFAULT_ACCOUNT_TYPE_FILTER);
  });

  it("keeps a valid stored jointInvestment and mei", () => {
    expect(resolveAccountTypeFilter({ jointInvestment: "required", mei: "required" })).toEqual({
      ...DEFAULT_ACCOUNT_TYPE_FILTER,
      jointInvestment: "required",
      mei: "required",
    });
  });
});

describe("accountTypeRequirementsOf", () => {
  it("always requires a joint account, even for the product default", () => {
    expect(accountTypeRequirementsOf(DEFAULT_ACCOUNT_TYPE_FILTER)).toEqual(["joint"]);
  });

  it("adds jointInvestment and mei when required, after the joint account", () => {
    const filter: AccountTypeFilter = { jointInvestment: "required", mei: "required" };

    expect(accountTypeRequirementsOf(filter)).toEqual(["joint", "jointInvestment", "mei"]);
  });
});

describe("unmetAccountTypeRequirements", () => {
  it("names nothing when no requirement is set", () => {
    expect(unmetAccountTypeRequirements(statuses({}), [])).toEqual([]);
  });

  it("requires a true joint account, a shared one does not satisfy it", () => {
    expect(unmetAccountTypeRequirements(statuses({ shared: "offered" }), ["joint"])).toEqual([
      "joint",
    ]);
    expect(unmetAccountTypeRequirements(statuses({ joint: "offered" }), ["joint"])).toEqual([]);
  });

  it("names jointInvestment and mei only when not offered", () => {
    expect(
      unmetAccountTypeRequirements(statuses({ jointInvestment: "not-offered" }), [
        "jointInvestment",
      ]),
    ).toEqual(["jointInvestment"]);
    expect(
      unmetAccountTypeRequirements(statuses({ mei: "offered" }), ["jointInvestment", "mei"]),
    ).toEqual(["jointInvestment"]);
  });

  it("never treats not-found as meeting a requirement", () => {
    expect(unmetAccountTypeRequirements(statuses({}), ["joint", "jointInvestment", "mei"])).toEqual(
      ["joint", "jointInvestment", "mei"],
    );
  });
});
