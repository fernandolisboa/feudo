import { describe, expect, it, vi } from "vitest";

const readHouseholdLedgerMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: vi.fn(),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./repository", () => ({
  createHouseholdLedgerRepository: () => ({
    listAccounts: () => [{ id: "acc-1", name: "Conta corrente", institutionName: "Banco Fixture" }],
  }),
}));
vi.mock("./ledger-read", () => ({ readHouseholdLedger: readHouseholdLedgerMock }));
vi.mock("./calculation-starts", () => ({
  readCalculationStarts: () => Promise.resolve(householdStarts()),
}));

import { getOverviewPageProps } from "./overview-page-props";
import { getTransactionsPageProps } from "./page-props";

import { householdStarts } from "./test/household-starts";
const SESSION = { userId: "user-1", householdId: "household-1" } as Parameters<
  typeof getTransactionsPageProps
>[0];
// 01:00 UTC on 14 October is still 13 October in America/Sao_Paulo.
const NOW = new Date("2026-10-14T01:00:00.000Z");
const KINDS = { overrides: new Map(), householdSubcategories: new Map() };
const NBSP = "\u00a0";

function ledgerRow(overrides: Record<string, unknown>) {
  return {
    id: "tx",
    date: "2026-10-05",
    occurredAt: null,
    description: "LOJA FICTICIA",
    amountCentavos: -1000,
    currency: "BRL",
    type: "debit",
    providerCategory: null,
    accountId: "acc-1",
    accountName: "Conta corrente",
    institutionName: "Banco Fixture",
    accountType: "checking",
    counterpartDocumentHash: null,
    counterpartType: null,
    accountHolderDocumentHash: null,
    manual: null,
    transferMark: null,
    categorization: { source: "manual", subcategory: { type: "product", id: "food.groceries" } },
    kind: "variable",
    internalTransfer: null,
    link: null,
    counted: true,
    ...overrides,
  };
}

const SALARY = ledgerRow({
  id: "salary",
  type: "credit",
  amountCentavos: 500000,
  categorization: { source: "manual", subcategory: { type: "product", id: "income.salary" } },
  kind: "income",
});
const GROCERIES = ledgerRow({ id: "today", date: "2026-10-13", amountCentavos: -20000 });
const FUTURE = ledgerRow({ id: "future", date: "2026-10-14", amountCentavos: 30000 });
const FUTURE_UNCATEGORIZED = ledgerRow({
  id: "future-uncategorized",
  date: "2026-10-28",
  amountCentavos: 700,
  categorization: null,
  kind: null,
});

function seed() {
  const rows = [FUTURE_UNCATEGORIZED, FUTURE, GROCERIES, SALARY];
  readHouseholdLedgerMock.mockResolvedValue({
    kinds: KINDS,
    rules: [],
    rows,
    padded: rows,
    starts: householdStarts(),
  });
}

describe("a transaction dated after today in the household's time zone", () => {
  it("stays out of Visão geral's totals, categories and chart, and is shown as scheduled", async () => {
    seed();

    const props = await getOverviewPageProps(SESSION, {}, NOW);

    expect(props.spendingCentavos).toBe(20000);
    expect(props.categorySpending.map((bar) => bar.amountLabel)).toEqual([`R$${NBSP}200,00`]);
    expect(props.series.at(-1)?.spendingCentavos).toBe(20000);
    expect(props.uncategorized.count).toBe(0);
    expect(props.scheduled).toEqual({
      count: 2,
      outgoingLabel: `R$${NBSP}307,00`,
      incomingLabel: null,
      otherCurrenciesScheduled: false,
    });
  });

  it("is tagged in the list and left out of its totals", async () => {
    seed();

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    expect(props.transactions.map((row) => [row.id, row.scheduled])).toEqual([
      ["future-uncategorized", true],
      ["future", true],
      ["today", false],
      ["salary", false],
    ]);
    expect(props.totals.spendingLabel).toBe(`R$${NBSP}200,00`);
    expect(props.scheduledCount).toBe(2);
  });

  it("is left out of Transações' uncategorized notice, as on Visão geral", async () => {
    seed();

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    expect(props.uncategorized.count).toBe(0);
  });

  it("is counted among the transfers left out, not as scheduled, when it is an internal transfer", async () => {
    const transfer = ledgerRow({ id: "bill", date: "2026-10-20", kind: "transfer" });
    readHouseholdLedgerMock.mockResolvedValue({
      kinds: KINDS,
      rules: [],
      rows: [transfer],
      padded: [transfer],
      starts: householdStarts(),
    });

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    expect(props.scheduledCount).toBe(0);
    expect(props.totals.transferCount).toBe(1);
  });
});

describe("what Categorizar never lists", () => {
  it("sends an uncategorized row in another currency to the list", async () => {
    const dollars = ledgerRow({ id: "usd", currency: "USD", categorization: null, kind: null });
    readHouseholdLedgerMock.mockResolvedValue({
      kinds: KINDS,
      rules: [],
      rows: [dollars],
      padded: [dollars],
      starts: householdStarts(),
    });

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    expect(props.uncategorized).toMatchObject({ count: 1, needsList: true });
  });
});

describe("whether a row already has a category", () => {
  it("follows the category in effect, not what the dialog prefills", async () => {
    const unmarked = ledgerRow({
      id: "unmarked",
      categorization: null,
      kind: null,
      manual: { type: "product", id: "transfers.own-accounts" },
      transferMark: false,
    });
    readHouseholdLedgerMock.mockResolvedValue({
      kinds: KINDS,
      rules: [],
      rows: [unmarked],
      padded: [unmarked],
      starts: householdStarts(),
    });

    const props = await getTransactionsPageProps(SESSION, {}, NOW);

    expect(props.transactions[0]?.categorize.subcategoryValue).not.toBeNull();
    expect(props.transactions[0]?.categorize.isCategorized).toBe(false);
  });
});

describe("a scope older than the categorization window", () => {
  it("is flagged on both screens, since guided categorization no longer reads it", async () => {
    readHouseholdLedgerMock.mockResolvedValue({
      kinds: KINDS,
      rules: [],
      rows: [],
      padded: [],
      starts: householdStarts(),
    });

    const inside = { mes: "2026-04" };
    const outside = { mes: "2026-03" };

    expect((await getOverviewPageProps(SESSION, inside, NOW)).uncategorized).toMatchObject({
      needsList: false,
    });
    expect((await getOverviewPageProps(SESSION, outside, NOW)).uncategorized).toMatchObject({
      needsList: true,
    });
    expect((await getTransactionsPageProps(SESSION, inside, NOW)).uncategorized).toMatchObject({
      needsList: false,
    });
    expect((await getTransactionsPageProps(SESSION, outside, NOW)).uncategorized).toMatchObject({
      needsList: true,
    });
    expect(
      (await getTransactionsPageProps(SESSION, { de: "2026-03-31" }, NOW)).uncategorized,
    ).toMatchObject({ needsList: true });
  });
});
