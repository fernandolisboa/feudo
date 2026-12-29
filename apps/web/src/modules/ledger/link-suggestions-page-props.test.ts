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
