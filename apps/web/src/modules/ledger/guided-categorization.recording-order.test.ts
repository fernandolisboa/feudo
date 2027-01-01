import { describe, expect, it, vi } from "vitest";

const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());
const getHouseholdSettingsMock = vi.hoisted(() => vi.fn());
const readHouseholdDashboardLinesMock = vi.hoisted(() => vi.fn());
const householdHasAccountsMock = vi.hoisted(() => vi.fn());
const listDeferredTransactionIdsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: recordFinancialDataAccessMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: getHouseholdSettingsMock,
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./dashboard-lines", () => ({
  readHouseholdDashboardLines: readHouseholdDashboardLinesMock,
  householdHasAccounts: householdHasAccountsMock,
}));

vi.mock("./categorization-repository", () => ({
  createCategorizationRepository: () => ({
    listDeferredTransactionIds: listDeferredTransactionIdsMock,
  }),
}));

import {
  countUncategorizedTransactions,
  getGuidedCategorizationProps,
} from "./guided-categorization";

import { householdStarts } from "./test/household-starts";

const SESSION = {
  userId: "user-1",
  householdId: "household-1",
  name: "Ana",
  email: "ana@example.com",
  theme: "caderno" as const,
  layout: "sidebar",
  termsVersion: "test",
};
const NOW = new Date("2026-10-13T12:00:00.000Z");
const KINDS = { overrides: new Map(), householdSubcategories: new Map() };

function uncategorizedRow(id: string, amountCentavos: number, currency = "BRL") {
  return {
    id,
    date: "2026-09-10",
    occurredAt: null,
    description: "PIX RECEBIDO EMPRESA",
    amountCentavos,
    currency,
    type: "credit" as const,
    providerCategory: null,
    accountId: "acc-1",
    accountName: "Conta",
    institutionName: "Banco",
    accountType: "checking" as const,
    counterpartDocumentHash: null,
    counterpartType: null,
    accountHolderDocumentHash: null,
    manual: null,
    transferMark: null,
    categorization: null,
    kind: null,
    internalTransfer: null,
  };
}

function resetAll() {
  recordFinancialDataAccessMock.mockReset().mockResolvedValue(undefined);
  getHouseholdSettingsMock.mockReset().mockResolvedValue(undefined);
  readHouseholdDashboardLinesMock.mockReset();
  householdHasAccountsMock.mockReset().mockResolvedValue(true);
  listDeferredTransactionIdsMock.mockReset().mockResolvedValue(new Set());
}

describe("guided categorization recording order (ADR-0008)", () => {
  it("never records access when the wizard's read fails", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockRejectedValue(new Error("read failed"));

    await expect(getGuidedCategorizationProps(SESSION, NOW)).rejects.toThrow("read failed");
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("never records access when reading what was left for later fails", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [uncategorizedRow("tx-1", 5000)],
      lines: [],
      earlierRows: [],
      starts: householdStarts(),
    });
    listDeferredTransactionIdsMock.mockRejectedValue(new Error("deferrals failed"));

    await expect(getGuidedCategorizationProps(SESSION, NOW)).rejects.toThrow("deferrals failed");
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records a transactions access only after the wizard's read resolved", async () => {
    resetAll();
    const order: string[] = [];
    readHouseholdDashboardLinesMock.mockImplementation(() => {
      order.push("read");
      return {
        kinds: KINDS,
        rows: [uncategorizedRow("tx-1", 5000)],
        lines: [],
        earlierRows: [],
        starts: householdStarts(),
      };
    });
    recordFinancialDataAccessMock.mockImplementation(() => {
      order.push("record");
    });

    const props = await getGuidedCategorizationProps(SESSION, NOW);

    expect(order).toEqual(["read", "record"]);
    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(SESSION, "transactions");
    expect(props.sinceLabel).toBe("abril de 2026");
    expect(props.items.map((item) => item.id)).toEqual(["tx-1"]);
  });

  it("reads the overview's window ending on the household's current month", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [],
      lines: [],
      earlierRows: [],
      starts: householdStarts(),
    });

    await getGuidedCategorizationProps(SESSION, NOW);

    expect(readHouseholdDashboardLinesMock).toHaveBeenCalledWith(
      {},
      { householdId: "household-1" },
      "2026-10",
      { timeZone: "America/Sao_Paulo" },
    );
  });

  it("counts the uncategorized rows of the household's currency without recording an access", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [
        uncategorizedRow("usd", 50000, "USD"),
        uncategorizedRow("brl", 40000),
        uncategorizedRow("brl-2", -2500),
      ],
      lines: [],
      earlierRows: [],
      starts: householdStarts(),
    });

    await expect(countUncategorizedTransactions(SESSION, NOW)).resolves.toBe(2);
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
    const props = await getGuidedCategorizationProps(SESSION, NOW);
    expect(props.items.map((item) => item.id).sort()).toEqual(["brl", "brl-2"]);
  });

  it("pre-fills a stored AI suggestion, labelled as the AI's own", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [{ ...uncategorizedRow("tx-1", -1000, "BRL"), type: "debit" }],
      lines: [],
      earlierRows: [],
      starts: householdStarts(),
    });

    const props = await getGuidedCategorizationProps(SESSION, NOW, {
      aiSuggestions: new Map([["tx-1", { type: "product", id: "food.groceries" }]]),
    });

    expect(props.items[0]?.suggestion?.source).toBe("ai");
  });

  it("counts, under aiPendingCount, what a press could still send", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [
        { ...uncategorizedRow("tx-1", -1000, "BRL"), type: "debit" },
        { ...uncategorizedRow("tx-2", -1000, "BRL"), type: "debit", description: "OUTRA LOJA" },
      ],
      lines: [],
      earlierRows: [],
      starts: householdStarts(),
    });

    const withoutAsk = await getGuidedCategorizationProps(SESSION, NOW);
    expect(withoutAsk.aiPendingCount).toBe(2);

    const withOneAsked = await getGuidedCategorizationProps(SESSION, NOW, {
      aiSuggestions: new Map([["tx-1", null]]),
    });
    expect(withOneAsked.aiPendingCount).toBe(1);
  });
});
