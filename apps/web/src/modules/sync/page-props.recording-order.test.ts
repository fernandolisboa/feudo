import { beforeEach, describe, expect, it, vi } from "vitest";

const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());
const listAccountsMock = vi.hoisted(() => vi.fn());
const getManualSyncQuotaMock = vi.hoisted(() => vi.fn());
const listRepeatedPairsMock = vi.hoisted(() => vi.fn());
const listSeparateAnswersMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: recordFinancialDataAccessMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: vi.fn().mockResolvedValue(null),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
  listHouseholds: vi.fn().mockResolvedValue([]),
}));
vi.mock("./repository", () => ({
  createHouseholdAccountsRepository: () => ({
    list: listAccountsMock,
    listMembers: vi.fn().mockResolvedValue([]),
  }),
  createSyncUserRepository: () => ({
    listConnections: vi.fn().mockResolvedValue([]),
    listOwnedAccounts: vi.fn().mockResolvedValue([]),
    getCredential: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("./repeated-accounts", () => ({
  listRepeatedPairs: listRepeatedPairsMock,
  listSeparateAnswers: listSeparateAnswersMock,
}));
vi.mock("./service", () => ({ getManualSyncQuota: getManualSyncQuotaMock }));

import { getAccountsSectionProps } from "./page-props";

const SESSION = {
  userId: "user-1",
  householdId: "household-1",
  name: "Ana",
  email: "ana@example.com",
  theme: "caderno" as const,
  layout: "sidebar" as const,
  termsVersion: "test",
};

beforeEach(() => {
  recordFinancialDataAccessMock.mockReset().mockResolvedValue(undefined);
  listAccountsMock.mockReset().mockResolvedValue([]);
  getManualSyncQuotaMock.mockReset().mockResolvedValue({ remaining: 1 });
  listRepeatedPairsMock.mockReset().mockResolvedValue([]);
  listSeparateAnswersMock.mockReset().mockResolvedValue([]);
});

describe("getAccountsSectionProps", () => {
  it("returns the pairs answered as different accounts", async () => {
    const answers = [{ older: { accountId: "a" }, newer: { accountId: "b" } }];
    listSeparateAnswersMock.mockResolvedValue(answers);

    expect((await getAccountsSectionProps(SESSION)).separateAnswers).toEqual(answers);
  });
});

describe("getAccountsSectionProps recording order (ADR-0008)", () => {
  it("records an overview access only after every read, the quota included", async () => {
    const order: string[] = [];
    listAccountsMock.mockImplementation(async () => {
      await Promise.resolve();
      order.push("accounts");
      return [];
    });
    getManualSyncQuotaMock.mockImplementation(async () => {
      await Promise.resolve();
      order.push("quota");
      return { remaining: 1 };
    });
    listRepeatedPairsMock.mockImplementation(async () => {
      await Promise.resolve();
      await Promise.resolve();
      order.push("repeated");
      return [];
    });
    recordFinancialDataAccessMock.mockImplementation(() => {
      order.push("record");
    });

    await getAccountsSectionProps(SESSION);

    expect(order).toEqual(["accounts", "quota", "repeated", "record"]);
    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(SESSION, "overview");
  });

  it.each([
    ["the accounts", listAccountsMock],
    ["the quota", getManualSyncQuotaMock],
    ["the repeated accounts", listRepeatedPairsMock],
  ])("never records access when reading %s fails", async (_name, read) => {
    read.mockRejectedValue(new Error("read failed"));

    await expect(getAccountsSectionProps(SESSION)).rejects.toThrow("read failed");

    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("serves nothing when the access cannot be recorded", async () => {
    recordFinancialDataAccessMock.mockRejectedValue(new Error("audit failed"));

    await expect(getAccountsSectionProps(SESSION)).rejects.toThrow("audit failed");
  });
});
