import { describe, expect, it, vi } from "vitest";

const readHouseholdLedgerMock = vi.hoisted(() => vi.fn());
const computeLinkSuggestionsMock = vi.hoisted(() => vi.fn());
const readCategorizationWindowMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: vi.fn(),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./repository", () => ({
  createHouseholdLedgerRepository: () => ({ listAccounts: () => [] }),
}));
vi.mock("./ledger-read", () => ({ readHouseholdLedger: readHouseholdLedgerMock }));
vi.mock("./link-suggestions", () => ({ computeLinkSuggestions: computeLinkSuggestionsMock }));
vi.mock("./categorization-window", () => ({
  readCategorizationWindow: readCategorizationWindowMock,
}));
vi.mock("./categorization-repository", () => ({
  createCategorizationRepository: () => ({ listDeferredTransactionIds: () => new Set() }),
}));
vi.mock("./dashboard-lines", () => ({ householdHasAccounts: () => true }));

import { getGuidedCategorizationProps } from "./guided-categorization";
import { getLinkSuggestionsProps } from "./link-suggestions-page-props";
import { getTransactionsPageProps } from "./page-props";

import { householdStarts } from "./test/household-starts";
const SESSION = { userId: "user-1", householdId: "household-1" } as Parameters<
  typeof getTransactionsPageProps
>[0];
const NOW = new Date("2026-10-13T12:00:00.000Z");
const KINDS = { overrides: new Map(), householdSubcategories: new Map() };
const NBSP = "\u00a0";

function cardPurchase(overrides: Record<string, unknown> = {}) {
  return {
    id: "card-1",
    date: "2026-10-05",
    occurredAt: null,
    description: "LOJA FICTICIA",
    amountCentavos: 4990,
    currency: "BRL",
    type: "debit",
    providerCategory: null,
    accountId: "acc-card",
    accountName: "Cartão",
    institutionName: "Banco Fixture",
    accountType: "credit_card",
    counterpartDocumentHash: null,
    counterpartType: null,
    accountHolderDocumentHash: null,
    manual: null,
    transferMark: null,
    categorization: null,
    kind: null,
    internalTransfer: null,
    link: null,
    counted: true,
    ...overrides,
  };
}

describe("a card purchase, stored positive with type debit, reads as money out", () => {
  it("in the categorize dialog, its own amount and its linked counterpart's", async () => {
    const purchase = cardPurchase({ link: { kind: "offset", counterpartId: "card-2" } });
    const reversal = cardPurchase({
      id: "card-2",
      type: "credit",
      amountCentavos: -4990,
      link: { kind: "offset", counterpartId: "card-1" },
    });
    readHouseholdLedgerMock.mockResolvedValue({
      kinds: KINDS,
      rules: [],
      rows: [purchase, reversal],
      padded: [purchase, reversal],
      starts: householdStarts(),
    });

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    const [first, second] = props.transactions;
    expect(first?.categorize.amountLabel).toBe(`-R$${NBSP}49,90`);
    expect(first?.categorize.link?.amountLabel).toBe(`R$${NBSP}49,90`);
    expect(second?.categorize.amountLabel).toBe(`R$${NBSP}49,90`);
    expect(second?.categorize.link?.amountLabel).toBe(`-R$${NBSP}49,90`);
    expect(second?.link?.ariaLabel).toContain(`-R$${NBSP}49,90`);
  });

  it("on Categorizar", async () => {
    readCategorizationWindowMock.mockResolvedValue({
      sinceLabel: "abril de 2026",
      startsDiffer: false,
      kinds: KINDS,
      rows: [cardPurchase()],
      history: [],
    });

    const props = await getGuidedCategorizationProps(SESSION, NOW);

    expect(props.items[0]?.amountLabel).toBe(`-R$${NBSP}49,90`);
  });

  it("on Vínculos", async () => {
    const debit = cardPurchase();
    const credit = cardPurchase({ id: "card-2", type: "credit", amountCentavos: -4990 });
    computeLinkSuggestionsMock.mockResolvedValue({
      rowById: new Map([
        [debit.id, debit],
        [credit.id, credit],
      ]),
      suggestions: [
        { debitTransactionId: "card-1", creditTransactionId: "card-2", kind: "offset" },
      ],
    });

    const props = await getLinkSuggestionsProps(SESSION, NOW);

    expect(props.items[0]?.amountLabel).toBe(`-R$${NBSP}49,90`);
  });
});
