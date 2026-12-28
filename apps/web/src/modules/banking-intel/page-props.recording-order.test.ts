import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPARISON_SETTINGS, DEFAULT_WEIGHT_LEVELS } from "@feudo/core";

const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());
const getHouseholdAveragesMock = vi.hoisted(() => vi.fn());
const getHouseholdBalancesMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: recordFinancialDataAccessMock }));
vi.mock("@/modules/ledger", () => ({ getHouseholdAverages: getHouseholdAveragesMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  canManageHouseholdSettings: () => false,
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: vi.fn().mockResolvedValue(null),
  getViewerRole: vi.fn().mockResolvedValue("member"),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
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
  getHouseholdAccountTypeOverrides: vi.fn().mockResolvedValue([]),
  getHouseholdBalances: getHouseholdBalancesMock,
}));

import { getBankDetailPageProps } from "./bank-detail-props";
import { getBanksPageProps, getCriteriaPageProps } from "./page-props";
import { getHouseholdCriteriaWeights } from "./service";

const SESSION = {
  userId: "user-1",
  householdId: "household-1",
  name: "Ana",
  email: "ana@example.com",
  theme: "caderno" as const,
  layout: "sidebar" as const,
  termsVersion: "test",
};
const NOW = new Date("2026-12-28T12:00:00.000Z");
const READERS = [
  ["getBanksPageProps", () => getBanksPageProps(SESSION, NOW)],
  ["getBankDetailPageProps", () => getBankDetailPageProps(SESSION, "itau", NOW)],
] as const;

beforeEach(() => {
  recordFinancialDataAccessMock.mockReset().mockResolvedValue(undefined);
  getHouseholdAveragesMock.mockReset().mockResolvedValue({ income: null, cardSpend: null });
  getHouseholdBalancesMock.mockReset().mockResolvedValue({
    savings: { totalCentavos: 0, accountCount: 0, byInstitution: new Map() },
    checkingCentavos: 0,
  });
});

describe.each(READERS)("%s recording order (ADR-0008)", (_name, read) => {
  it("never records access when reading the household's figures fails", async () => {
    getHouseholdAveragesMock.mockRejectedValue(new Error("read failed"));

    await expect(read()).rejects.toThrow("read failed");

    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records a banks access only after the figures were read", async () => {
    const order: string[] = [];
    getHouseholdAveragesMock.mockImplementation(async () => {
      await Promise.resolve();
      order.push("read");
      return { income: null, cardSpend: null };
    });
    recordFinancialDataAccessMock.mockImplementation(() => {
      order.push("record");
    });

    await read();

    expect(order).toEqual(["read", "record"]);
    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(SESSION, "banks");
  });
});

describe("getCriteriaPageProps recording order (ADR-0008)", () => {
  it("never records access when reading the household's settings fails", async () => {
    vi.mocked(getHouseholdCriteriaWeights).mockRejectedValueOnce(new Error("read failed"));

    await expect(getCriteriaPageProps(SESSION, NOW)).rejects.toThrow("read failed");

    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records a banks access and loads no card figures", async () => {
    await getCriteriaPageProps(SESSION, NOW);

    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(SESSION, "banks");
    expect(getHouseholdAveragesMock).not.toHaveBeenCalled();
    expect(getHouseholdBalancesMock).not.toHaveBeenCalled();
  });
});

describe("getBankDetailPageProps for an unknown bank", () => {
  it("records nothing", async () => {
    expect(await getBankDetailPageProps(SESSION, "banco-imaginario", NOW)).toBeNull();
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });
});
