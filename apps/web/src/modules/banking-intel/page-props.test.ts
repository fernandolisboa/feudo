import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BANK_PROFILE_CRITERIA,
  DEFAULT_ACCOUNT_TYPE_FILTER,
  DEFAULT_COMPARISON_SETTINGS,
  DEFAULT_WEIGHT_LEVELS,
  type AccountTypeStatus,
  type BankProfileCriterion,
} from "@feudo/core";

const getHouseholdSettingsMock = vi.hoisted(() => vi.fn());
const getHouseholdCriteriaWeightsMock = vi.hoisted(() => vi.fn());
const getHouseholdInstitutionsMock = vi.hoisted(() => vi.fn());
const getHouseholdOverridesMock = vi.hoisted(() => vi.fn());
const getHouseholdAccountTypeOverridesMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/ledger", () => ({ getHouseholdAverages: vi.fn() }));
vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./card-cost-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./card-cost-view")>()),
  loadHouseholdFigures: vi.fn(),
  buildCardCostView: vi.fn(),
  cardCostLine: () => null,
}));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  getViewerRole: vi.fn().mockResolvedValue("owner"),
  householdScope: () => ({ householdId: "household-1" }),
  getHouseholdSettings: getHouseholdSettingsMock,
}));
vi.mock("./service", () => ({
  getHouseholdCriteriaWeights: getHouseholdCriteriaWeightsMock,
  getHouseholdInstitutions: getHouseholdInstitutionsMock,
  getHouseholdOverrides: getHouseholdOverridesMock,
  getHouseholdAccountTypeOverrides: getHouseholdAccountTypeOverridesMock,
}));

function scorableProfile(institutionId: string, jointStatus: AccountTypeStatus) {
  return {
    institutionId,
    criteria: Object.fromEntries(
      BANK_PROFILE_CRITERIA.map((criterion) => [
        criterion,
        { status: "scored" as const, score: 60, reviewedAt: "2026-10-01" },
      ]),
    ) as Record<BankProfileCriterion, { status: "scored"; score: number; reviewedAt: string }>,
    accountTypes: {
      joint: jointStatus,
      shared: "not-offered" as AccountTypeStatus,
      jointInvestment: "not-offered" as AccountTypeStatus,
      mei: "not-offered" as AccountTypeStatus,
    },
  };
}

function fullProfile(institutionId: string, jointStatus: AccountTypeStatus) {
  const { accountTypes, ...rest } = scorableProfile(institutionId, jointStatus);
  return {
    ...rest,
    accountTypes: Object.fromEntries(
      Object.entries(accountTypes).map(([type, status]) => [
        type,
        { status, reviewedAt: "2026-10-01" },
      ]),
    ),
  };
}

const scorable = vi.hoisted(() => [] as ReturnType<typeof scorableProfile>[]);
const full = vi.hoisted(() => [] as ReturnType<typeof fullProfile>[]);

vi.mock("./bank-profiles", () => ({
  BANK_PROFILES: full,
  referenceProfileOf: (institutionId: string) =>
    full.find((profile) => profile.institutionId === institutionId),
  scorableProfiles: () => scorable,
}));
scorable.push(scorableProfile("bank-a", "offered"), scorableProfile("bank-b", "not-offered"));
full.push(fullProfile("bank-a", "offered"), fullProfile("bank-b", "not-offered"));

import {
  accountTypeFilterSummary,
  banksComparisonView,
  criterionLabel,
  getBanksPageProps,
  getCriteriaPageProps,
  loadHouseholdBankComparison,
} from "./page-props";
import { t } from "./strings";

function accountTypeOverride(institutionId: string, offered: boolean, baseReviewedAt: string) {
  return {
    institutionId,
    accountType: "joint" as const,
    offered,
    note: "Conta conjunta nova.",
    sourceUrl: null,
    baseReviewedAt,
    updatedAt: new Date("2026-10-14T12:00:00.000Z"),
  };
}

beforeEach(() => {
  getHouseholdSettingsMock.mockReset().mockResolvedValue(null);
  getHouseholdOverridesMock.mockReset().mockResolvedValue([]);
  getHouseholdAccountTypeOverridesMock.mockReset().mockResolvedValue([]);
  getHouseholdInstitutionsMock
    .mockReset()
    .mockResolvedValue({ hasAccounts: false, institutionIds: [], unrecognizedLabels: [] });
});

async function buildView(
  scope: { householdId: string },
  options: { now: Date; canManage: boolean },
) {
  return banksComparisonView(
    await loadHouseholdBankComparison(scope, options.now),
    options.canManage,
  );
}

describe("banksComparisonView", () => {
  it("says no bank has the account types the household marked as required, with no candidates, when neither bank offers it", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: {
        ...DEFAULT_COMPARISON_SETTINGS,
        accountTypeFilter: { ...DEFAULT_ACCOUNT_TYPE_FILTER, mei: "required" },
      },
      isCustom: true,
    });

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.headline).toBe(t.headline.noneMeetsRequirements);
    expect(props.candidates).toEqual([]);
  });

  it("names a candidate when at least one bank meets the household's account-type filter", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: {
        ...DEFAULT_COMPARISON_SETTINGS,
        accountTypeFilter: DEFAULT_ACCOUNT_TYPE_FILTER,
      },
      isCustom: true,
    });

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.headline).toBe(t.headline.candidate.replace("{bank}", "bank-a"));
    expect(props.candidates.map((candidate) => candidate.institutionId)).toEqual(["bank-a"]);
    expect(props.candidates[0]).not.toHaveProperty("cardCostLine");
  });

  it("says no bank with a joint account has a score when none of them has evidence", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: DEFAULT_COMPARISON_SETTINGS,
      isCustom: false,
    });
    const scored = [...scorable];
    scorable.splice(
      0,
      scorable.length,
      ...scored.map((profile) => ({
        ...profile,
        criteria: Object.fromEntries(
          BANK_PROFILE_CRITERIA.map((criterion) => [
            criterion,
            { status: "insufficient-evidence", reviewedAt: "2026-10-01" },
          ]),
        ) as unknown as (typeof profile)["criteria"],
      })),
    );

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    ).finally(() => scorable.splice(0, scorable.length, ...scored));

    expect(props.headline).toBe(t.headline.noCandidate);
    expect(props.candidates).toEqual([]);
  });

  it("describes the filter in the summary sentence, counting the banks that meet it", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: {
        ...DEFAULT_COMPARISON_SETTINGS,
        accountTypeFilter: DEFAULT_ACCOUNT_TYPE_FILTER,
      },
      isCustom: true,
    });

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.accountTypeFilterSummary).toBe("1 dos 2 bancos avaliados tem conta conjunta.");
  });

  it("joins three required account types with Portuguese list grammar, the joint account first", () => {
    const summary = accountTypeFilterSummary(
      { jointInvestment: "required", mei: "required" },
      13,
      2,
    );

    expect(summary).toBe(
      "2 dos 13 bancos avaliados têm conta conjunta, conta de investimento conjunta e conta MEI.",
    );
  });

  it("says in words when no bank or six banks have a joint account", () => {
    expect(accountTypeFilterSummary(DEFAULT_ACCOUNT_TYPE_FILTER, 13, 6)).toBe(
      "6 dos 13 bancos avaliados têm conta conjunta.",
    );
    expect(accountTypeFilterSummary(DEFAULT_ACCOUNT_TYPE_FILTER, 13, 0)).toBe(
      "Nenhum dos 13 bancos avaliados tem conta conjunta.",
    );
  });

  it("badges a candidate the household already uses and tags it twice in the full list", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: DEFAULT_COMPARISON_SETTINGS,
      isCustom: false,
    });
    getHouseholdInstitutionsMock.mockResolvedValue({
      hasAccounts: true,
      institutionIds: ["bank-a"],
      unrecognizedLabels: [],
    });

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.candidates.map((candidate) => [candidate.institutionId, candidate.inUse])).toEqual(
      [["bank-a", true]],
    );
    expect(props.candidates[0]?.emptyPros).toBe(
      t.candidates.noProsMedian.replace("{threshold}", "10"),
    );
    expect(props.baselineNotice).toBeNull();
    expect(props.reviewed.find((row) => row.institutionId === "bank-a")?.tags).toEqual([
      t.reviewed.current,
      t.reviewed.candidate,
    ]);
  });

  it("scores with the household's account-type corrections, marks the corrected bank and links every bank to its page", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: {
        ...DEFAULT_COMPARISON_SETTINGS,
        accountTypeFilter: DEFAULT_ACCOUNT_TYPE_FILTER,
      },
      isCustom: true,
    });
    getHouseholdAccountTypeOverridesMock.mockResolvedValue([
      accountTypeOverride("bank-b", true, "2026-10-01"),
    ]);

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.candidates.map((candidate) => candidate.institutionId)).toEqual(
      expect.arrayContaining(["bank-b"]),
    );
    expect(props.reviewed.find((row) => row.institutionId === "bank-b")?.overriddenLabel).toBe(
      "corrigido pela casa: Conta conjunta",
    );
    expect(props.reviewed.every((row) => row.href === `/bancos/${row.institutionId}`)).toBe(true);
    expect(props.overridesNotice).toBeNull();
  });

  it("tells the household when the reference was reviewed after one of its account-type corrections", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: DEFAULT_COMPARISON_SETTINGS,
      isCustom: false,
    });
    getHouseholdAccountTypeOverridesMock.mockResolvedValue([
      accountTypeOverride("bank-a", true, "2026-09-09"),
    ]);

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.overridesNotice).toBe(t.overridesNotice.one.replace("{banks}", "bank-a"));
  });

  it("shows what a bank offers next to the reviewed row", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: DEFAULT_COMPARISON_SETTINGS,
      isCustom: false,
    });

    const props = await buildView(
      { householdId: "household-1" },
      { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true },
    );

    expect(props.reviewed.find((row) => row.institutionId === "bank-a")?.offeredTypesLine).toBe(
      "conjunta",
    );
    expect(
      props.reviewed.find((row) => row.institutionId === "bank-b")?.offeredTypesLine,
    ).toBeNull();
  });
});

describe("page headlines and corrected account types", () => {
  const options = { now: new Date("2026-10-14T12:00:00.000Z"), canManage: true };
  const stored = {
    levels: DEFAULT_WEIGHT_LEVELS,
    options: DEFAULT_COMPARISON_SETTINGS,
    isCustom: false,
  };

  it("has Bancos talk about the score and Critérios about the weights", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue(stored);

    const view = await buildView({ householdId: "household-1" }, options);

    expect(view.banksHeadline).toBe("Maior nota entre os que têm conta conjunta: bank-a.");
    expect(view.criteriaHeadline).toBe("O que mais pesa na nota dos bancos: tarifas.");
  });

  it("joins tied heaviest criteria and stops listing them past three", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      ...stored,
      levels: { ...DEFAULT_WEIGHT_LEVELS, security: 5 },
    });
    const tied = await buildView({ householdId: "household-1" }, options);
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      ...stored,
      levels: Object.fromEntries(BANK_PROFILE_CRITERIA.map((criterion) => [criterion, 3])),
    });
    const allEqual = await buildView({ householdId: "household-1" }, options);

    expect(tied.criteriaHeadline).toBe("O que mais pesa na nota dos bancos: segurança e tarifas.");
    expect(allEqual.criteriaHeadline).toBe(t.headline.criteriaEven);
  });

  it("drops the reference condition from an account type the household corrected", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue(stored);
    const reference = full[0];
    if (!reference) throw new Error("missing fixture");
    const original = reference.accountTypes;
    reference.accountTypes = {
      ...original,
      joint: { ...original.joint, conditionPtBr: "parou de abrir" },
    } as typeof original;
    try {
      const before = await buildView({ householdId: "household-1" }, options);
      getHouseholdAccountTypeOverridesMock.mockResolvedValue([
        accountTypeOverride("bank-a", true, "2026-10-01"),
      ]);
      const after = await buildView({ householdId: "household-1" }, options);
      const line = (view: typeof before) =>
        view.reviewed.find((row) => row.institutionId === "bank-a")?.offeredTypesLine;

      expect(line(before)).toBe("conjunta (parou de abrir)");
      expect(line(after)).toBe("conjunta");
    } finally {
      reference.accountTypes = original;
    }
  });

  it("sends each page its own headline", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue(stored);
    const session = {} as Parameters<typeof getBanksPageProps>[0];

    const banks = await getBanksPageProps(session, options.now);
    const criteria = await getCriteriaPageProps(session, options.now);

    expect(banks.headline).toMatch(/^Maior nota/);
    expect(criteria.headline).toMatch(/^O que mais pesa/);
    expect(banks.emptyCandidates).toBeNull();
  });

  it("explains an empty candidate list", async () => {
    getHouseholdCriteriaWeightsMock.mockResolvedValue({
      ...stored,
      options: {
        ...DEFAULT_COMPARISON_SETTINGS,
        accountTypeFilter: { ...DEFAULT_ACCOUNT_TYPE_FILTER, mei: "required" },
      },
    });

    const view = await buildView({ householdId: "household-1" }, options);

    expect(view.emptyCandidates).toBe(t.candidates.emptyNoneMeets);
    expect(view.banksHeadline).toBe(t.headline.noneMeetsRequirements);
  });

  describe("when banks share the top score", () => {
    async function headlineFor(ids: readonly string[], candidateCount = 1) {
      getHouseholdCriteriaWeightsMock.mockResolvedValue({
        ...stored,
        options: { ...DEFAULT_COMPARISON_SETTINGS, candidateCount },
      });
      const original = [...scorable];
      scorable.splice(0, scorable.length, ...ids.map((id) => scorableProfile(id, "offered")));
      try {
        return await buildView({ householdId: "household-1" }, options);
      } finally {
        scorable.splice(0, scorable.length, ...original);
      }
    }

    it("names up to three of them, even beyond the candidate count", async () => {
      const two = await headlineFor(["bank-a", "bank-b"]);
      const three = await headlineFor(["bank-a", "bank-b", "bank-c"]);

      expect(two.banksHeadline).toBe(
        "Empate na maior nota entre os que têm conta conjunta: bank-a e bank-b.",
      );
      expect(three.banksHeadline).toBe(
        "Empate na maior nota entre os que têm conta conjunta: bank-a, bank-b e bank-c.",
      );
      expect(two.headline).toBe(
        "bank-a e bank-b empatam como os bancos com conta conjunta que mais combinam com a casa.",
      );
      expect(three.headline).toBe(
        "bank-a, bank-b e bank-c empatam como os bancos com conta conjunta que mais combinam com a casa.",
      );
    });

    it("gives them the same place on the cards and the reviewed rows", async () => {
      const view = await headlineFor(["bank-a", "bank-b", "bank-c"], 3);

      expect(view.candidates.map((candidate) => candidate.rankLabel)).toEqual(["1º", "1º", "1º"]);
      expect(view.reviewed.map((row) => row.positionLabel)).toEqual(["1º", "1º", "1º"]);
    });

    it("counts them past three", async () => {
      const view = await headlineFor(["bank-a", "bank-b", "bank-c", "bank-d"], 3);

      expect(view.banksHeadline).toBe(
        "4 bancos empatam na maior nota entre os que têm conta conjunta.",
      );
      expect(view.headline).toBe(
        "4 bancos com conta conjunta empatam na maior nota com os pesos da casa.",
      );
    });
  });

  it("calls the criterion by the name that reads the right way round", () => {
    expect(criterionLabel("lockIn")).toBe("Facilidade de sair");
  });
});
