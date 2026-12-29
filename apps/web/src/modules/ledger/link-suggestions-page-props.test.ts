import { describe, expect, it, vi } from "vitest";

const computeLinkSuggestionsMock = vi.hoisted(() => vi.fn());
const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: recordFinancialDataAccessMock }));
vi.mock("./link-suggestions", () => ({ computeLinkSuggestions: computeLinkSuggestionsMock }));
vi.mock("./dashboard-lines", () => ({ householdHasAccounts: () => Promise.resolve(true) }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({ householdScope: () => ({}) }));

import { getLinkSuggestionsProps } from "./link-suggestions-page-props";

const SESSION = { userId: "user-1", householdId: "household-1" } as Parameters<
  typeof getLinkSuggestionsProps
>[0];
const NOW = new Date("2026-10-13T12:00:00.000Z");

describe("getLinkSuggestionsProps (ADR-0008)", () => {
  it("records no access when the suggestion read fails", async () => {
    computeLinkSuggestionsMock.mockRejectedValue(new Error("read failed"));

    await expect(getLinkSuggestionsProps(SESSION, NOW)).rejects.toThrow("read failed");
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records one transactions access once the read succeeds", async () => {
    computeLinkSuggestionsMock.mockResolvedValue({ rowById: new Map(), suggestions: [] });

    await expect(getLinkSuggestionsProps(SESSION, NOW)).resolves.toEqual({
      items: [],
      pendingCount: 0,
      hasAccounts: true,
    });
    expect(recordFinancialDataAccessMock).toHaveBeenCalledExactlyOnceWith(SESSION, "transactions");
  });
});

describe("getLinkSuggestionsProps order", () => {
  it("lists the newest debit first and keeps the core order between debits of one day", async () => {
    const debit = (id: string, date: string) =>
      [
        id,
        {
          id,
          date,
          description: id,
          amountCentavos: -1000,
          currency: "BRL",
          type: "debit",
          accountType: "checking",
          institutionName: "Banco Fixture",
          accountName: "Conta corrente",
        },
      ] as const;
    computeLinkSuggestionsMock.mockResolvedValue({
      rowById: new Map([
        debit("old", "2026-09-30"),
        debit("new-b", "2026-10-02"),
        debit("new-a", "2026-10-02"),
        debit("credit", "2026-09-01"),
      ]),
      suggestions: ["old", "new-b", "new-a"].map((id) => ({
        debitTransactionId: id,
        creditTransactionId: "credit",
        kind: "offset",
      })),
    });

    const { items } = await getLinkSuggestionsProps(SESSION, NOW);

    expect(items.map((item) => item.debitTransactionId)).toEqual(["new-b", "new-a", "old"]);
  });
});
