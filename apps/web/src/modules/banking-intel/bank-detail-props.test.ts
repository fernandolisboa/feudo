import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPARISON_SETTINGS, DEFAULT_WEIGHT_LEVELS } from "@feudo/core";

const overridesMock = vi.hoisted(() => vi.fn());
const costMock = vi.hoisted(() => vi.fn());
const figuresMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/ledger", () => ({ getHouseholdAverages: vi.fn() }));
vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./card-cost-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./card-cost-view")>()),
  loadHouseholdFigures: figuresMock,
  annualCostCentavos: costMock,
  waiverViews: () => [],
}));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  getViewerRole: vi.fn().mockResolvedValue("owner"),
  householdScope: () => ({ householdId: "household-1" }),
  getHouseholdSettings: vi.fn().mockResolvedValue(null),
}));
vi.mock("./service", () => ({
  getHouseholdCriteriaWeights: vi.fn().mockResolvedValue({
    levels: DEFAULT_WEIGHT_LEVELS,
    options: DEFAULT_COMPARISON_SETTINGS,
    isCustom: false,
  }),
  getHouseholdInstitutions: vi
    .fn()
    .mockResolvedValue({ hasAccounts: false, institutionIds: [], unrecognizedLabels: [] }),
  getHouseholdOverrides: vi.fn().mockResolvedValue([]),
  getHouseholdAccountTypeOverrides: overridesMock,
}));
vi.mock("./bank-profiles", async (importOriginal) => {
  const original = await importOriginal<typeof import("./bank-profiles")>();
  const withCondition = original.BANK_PROFILES.map((profile) => ({
    ...profile,
    accountTypes: {
      ...profile.accountTypes,
      joint: { ...profile.accountTypes.joint, conditionPtBr: "parou de abrir" },
    },
  }));
  return {
    ...original,
    BANK_PROFILES: withCondition,
    referenceProfileOf: (institutionId: string) =>
      withCondition.find((profile) => profile.institutionId === institutionId),
  };
});

import { getBankDetailPageProps } from "./bank-detail-props";

const session = {} as Parameters<typeof getBankDetailPageProps>[0];
const NOW = new Date("2026-10-14T12:00:00.000Z");

async function jointCondition() {
  const props = await getBankDetailPageProps(session, "nubank", NOW);
  return props?.accountTypes.find((item) => item.type === "joint")?.condition;
}

beforeEach(() => {
  overridesMock.mockReset().mockResolvedValue([]);
  costMock.mockReset().mockReturnValue(null);
  figuresMock.mockReset();
});

describe("getBankDetailPageProps account-type condition", () => {
  it("shows the reference condition until the household corrects the type", async () => {
    expect(await jointCondition()).toBe("parou de abrir");

    overridesMock.mockResolvedValue([
      {
        institutionId: "nubank",
        accountType: "joint",
        offered: true,
        note: "Conta conjunta nova.",
        sourceUrl: null,
        baseReviewedAt: "2026-10-01",
        updatedAt: NOW,
      },
    ]);

    expect(await jointCondition()).toBeNull();
  });
});

describe("getBankDetailPageProps card cost", () => {
  it.each([
    [false, "R$ 414,00 por ano"],
    [true, "R$ 414,00 por ano · ainda do grupo anterior"],
  ])("says when the spend behind it is the previous group's (%s)", async (previousGroup, label) => {
    figuresMock.mockResolvedValue({ cardSpend: { previousGroup } });
    costMock.mockReturnValue(41_400);

    const props = await getBankDetailPageProps(session, "itau", NOW);

    expect(props?.pricing?.costLabel?.replace(/\u00a0/g, " ")).toBe(label);
  });
});
