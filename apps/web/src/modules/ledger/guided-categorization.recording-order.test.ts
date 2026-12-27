import { formatMoney } from "@feudo/core";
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

import { getCategorizationNudgeProps, getGuidedCategorizationProps } from "./guided-categorization";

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
      return { kinds: KINDS, rows: [uncategorizedRow("tx-1", 5000)], lines: [], earlierRows: [] };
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
    });

    await getGuidedCategorizationProps(SESSION, NOW);

    expect(readHouseholdDashboardLinesMock).toHaveBeenCalledWith(
      {},
      { householdId: "household-1" },
      "2026-10",
      { timeZone: "America/Sao_Paulo", analysisStart: null },
    );
  });

  it("shows no notice and records nothing when nothing is uncategorized", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [],
      lines: [],
      earlierRows: [],
    });

    await expect(getCategorizationNudgeProps(SESSION, NOW)).resolves.toBeNull();
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records the notice's access after its read and returns count, amount and window start", async () => {
    resetAll();
    const order: string[] = [];
    readHouseholdDashboardLinesMock.mockImplementation(() => {
      order.push("read");
      return {
        kinds: KINDS,
        rows: [uncategorizedRow("tx-1", 5000), uncategorizedRow("tx-2", -2500)],
        lines: [],
        earlierRows: [],
      };
    });
    recordFinancialDataAccessMock.mockImplementation(() => {
      order.push("record");
    });

    const props = await getCategorizationNudgeProps(SESSION, NOW);

    expect(order).toEqual(["read", "record"]);
    expect(props).toEqual({
      count: 2,
      amountLabel: formatMoney({ amountCentavos: 7500, currency: "BRL" }),
      sinceLabel: "abril de 2026",
    });
  });

  it("leaves foreign-currency rows out of the notice and the queue, like the overview's numbers", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [uncategorizedRow("usd", 50000, "USD"), uncategorizedRow("brl", 40000)],
      lines: [],
      earlierRows: [],
    });

    const nudge = await getCategorizationNudgeProps(SESSION, NOW);
    const props = await getGuidedCategorizationProps(SESSION, NOW);

    expect(nudge?.count).toBe(1);
    expect(nudge?.amountLabel).toBe(formatMoney({ amountCentavos: 40000, currency: "BRL" }));
    expect(props.items.map((item) => item.id)).toEqual(["brl"]);
  });

  it("shows nothing at all for a household whose only uncategorized rows are in another currency", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [uncategorizedRow("usd", 12000, "USD")],
      lines: [],
      earlierRows: [],
    });

    await expect(getCategorizationNudgeProps(SESSION, NOW)).resolves.toBeNull();
  });

  it("pre-fills a stored AI suggestion, labelled as the AI's own", async () => {
    resetAll();
    readHouseholdDashboardLinesMock.mockResolvedValue({
      kinds: KINDS,
      rows: [{ ...uncategorizedRow("tx-1", -1000, "BRL"), type: "debit" }],
      lines: [],
      earlierRows: [],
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
    });

    const withoutAsk = await getGuidedCategorizationProps(SESSION, NOW);
    expect(withoutAsk.aiPendingCount).toBe(2);

    const withOneAsked = await getGuidedCategorizationProps(SESSION, NOW, {
      aiSuggestions: new Map([["tx-1", null]]),
    });
    expect(withOneAsked.aiPendingCount).toBe(1);
  });
});
