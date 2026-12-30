import type {
  PluggyAccount,
  PluggyInvestment,
  PluggyItem,
  PluggyTransaction,
} from "./pluggy-schemas";

// Pluggy-shaped fixtures (ADR-0005): what the real API returns for a
// personal Meu Pluggy connection, minus fields the normalizer never reads.
// Documents are the well-known test numbers, never a real person's.

export const FAKE_ITEM_BANCO_FIXTURE = "0f1e2d3c-4b5a-4a6b-8c7d-8e9f0a1b2c3d";
export const FAKE_ITEM_CORRETORA_FIXTURE = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
export const FAKE_ITEM_RESERVA_FIXTURE = "2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f";
// Banco Fixture authorized again: the same accounts and transactions, all under
// new ids.
export const FAKE_ITEM_BANCO_RECONNECTED = "9f8e7d6c-5b4a-4938-8271-605f4e3d2c1b";
export const FAKE_INVALID_CLIENT_SECRET = "invalid";
export const FAKE_HOLDER_DOCUMENT = "123.456.789-09";
export const FAKE_RESERVA_CHECKING_ACCOUNT = "a3000000-0000-4000-8000-000000000001";

export const FAKE_ITEMS: Record<string, PluggyItem> = {
  [FAKE_ITEM_BANCO_FIXTURE]: {
    id: FAKE_ITEM_BANCO_FIXTURE,
    connector: { id: 601, name: "Banco Fixture" },
    status: "UPDATED",
    lastUpdatedAt: "2026-09-18T09:10:00.000Z",
  },
  [FAKE_ITEM_CORRETORA_FIXTURE]: {
    id: FAKE_ITEM_CORRETORA_FIXTURE,
    connector: { id: 602, name: "Corretora Fixture" },
    status: "UPDATED",
    lastUpdatedAt: "2026-09-18T09:12:00.000Z",
  },
  [FAKE_ITEM_RESERVA_FIXTURE]: {
    id: FAKE_ITEM_RESERVA_FIXTURE,
    connector: { id: 603, name: "Banco Reserva Fixture" },
    status: "UPDATED",
    lastUpdatedAt: "2026-09-18T09:14:00.000Z",
  },
};

export const FAKE_ACCOUNTS: Record<string, PluggyAccount[]> = {
  [FAKE_ITEM_BANCO_FIXTURE]: [
    {
      id: "a1000000-0000-4000-8000-000000000001",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta corrente",
      marketingName: "Conta Fixture",
      balance: 1234.56,
      currencyCode: "BRL",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
    {
      id: "a1000000-0000-4000-8000-000000000002",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "BANK",
      subtype: "SAVINGS_ACCOUNT",
      name: "Poupança",
      marketingName: null,
      balance: 5000,
      currencyCode: "BRL",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
    {
      id: "a1000000-0000-4000-8000-000000000003",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Cartão Fixture Platinum",
      marketingName: "Fixture Platinum",
      balance: 350.1,
      currencyCode: "BRL",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
    {
      id: "a1000000-0000-4000-8000-000000000004",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta global",
      marketingName: null,
      balance: 120,
      currencyCode: "USD",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
  ],
  [FAKE_ITEM_CORRETORA_FIXTURE]: [],
  [FAKE_ITEM_RESERVA_FIXTURE]: [
    {
      id: FAKE_RESERVA_CHECKING_ACCOUNT,
      itemId: FAKE_ITEM_RESERVA_FIXTURE,
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta corrente",
      marketingName: null,
      balance: 2000,
      currencyCode: "BRL",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
    {
      id: "a3000000-0000-4000-8000-000000000002",
      itemId: FAKE_ITEM_RESERVA_FIXTURE,
      type: "BANK",
      subtype: "SAVINGS_ACCOUNT",
      name: "Poupança",
      marketingName: null,
      balance: 3000,
      currencyCode: "BRL",
      taxNumber: FAKE_HOLDER_DOCUMENT,
    },
  ],
};

export const FAKE_INVESTMENTS: Record<string, PluggyInvestment[]> = {
  [FAKE_ITEM_BANCO_FIXTURE]: [
    {
      id: "b1000000-0000-4000-8000-000000000001",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "FIXED_INCOME",
      subtype: "CDB",
      name: "CDB Fixture 110% CDI",
      balance: 10250.75,
      currencyCode: "BRL",
      rate: 110,
      rateType: "CDI",
      fixedAnnualRate: null,
      dueDate: "2028-01-15T03:00:00.000Z",
      purchaseDate: "2025-02-01T03:00:00.000Z",
      issueDate: "2025-02-01T03:00:00.000Z",
      status: "ACTIVE",
      owner: "Titular Fixture",
    },
    {
      id: "b1000000-0000-4000-8000-000000000002",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "FIXED_INCOME",
      subtype: "LCI",
      name: "LCI Fixture 92% CDI",
      balance: 4000,
      currencyCode: "BRL",
      rate: 92,
      rateType: "CDI",
      fixedAnnualRate: null,
      dueDate: "2027-06-30T03:00:00.000Z",
      purchaseDate: null,
      issueDate: null,
      status: "ACTIVE",
      owner: "Titular Fixture",
    },
  ],
  [FAKE_ITEM_CORRETORA_FIXTURE]: [
    {
      id: "b2000000-0000-4000-8000-000000000001",
      itemId: FAKE_ITEM_CORRETORA_FIXTURE,
      type: "FIXED_INCOME",
      subtype: "TREASURY",
      name: "Tesouro Selic 2029",
      balance: 15000.4,
      currencyCode: "BRL",
      rate: 100,
      rateType: "SELIC",
      fixedAnnualRate: null,
      dueDate: "2029-03-01T03:00:00.000Z",
      purchaseDate: "2024-08-12T03:00:00.000Z",
      issueDate: null,
      status: "ACTIVE",
      owner: "Titular Fixture",
    },
    {
      id: "b2000000-0000-4000-8000-000000000002",
      itemId: FAKE_ITEM_CORRETORA_FIXTURE,
      type: "FIXED_INCOME",
      subtype: "CDB",
      name: "CDB Corretora 102% CDI",
      balance: 8000,
      currencyCode: "BRL",
      rate: 102,
      rateType: "CDI",
      fixedAnnualRate: null,
      dueDate: "2029-05-02T03:00:00.000Z",
      purchaseDate: "2025-05-02T03:00:00.000Z",
      issueDate: null,
      status: "ACTIVE",
      owner: "Titular Fixture",
      issuer: "BANCO BTG PACTUAL S.A.",
      issuerCNPJ: "30.306.294/0001-45",
    },
  ],
  [FAKE_ITEM_RESERVA_FIXTURE]: [
    {
      id: "b3000000-0000-4000-8000-000000000001",
      itemId: FAKE_ITEM_RESERVA_FIXTURE,
      type: "FIXED_INCOME",
      subtype: "CDB",
      name: "CDB Liquidez Diária 100% CDI",
      balance: 4000,
      currencyCode: "BRL",
      rate: 100,
      rateType: "CDI",
      fixedAnnualRate: null,
      dueDate: "2030-01-10T03:00:00.000Z",
      purchaseDate: "2024-01-10T03:00:00.000Z",
      issueDate: "2024-01-10T03:00:00.000Z",
      status: "ACTIVE",
      owner: "Titular Fixture",
    },
  ],
};

export const FAKE_TRANSACTIONS: Record<string, PluggyTransaction[]> = {
  "a1000000-0000-4000-8000-000000000001": [
    {
      id: "c1000000-0000-4000-8000-000000000001",
      accountId: "a1000000-0000-4000-8000-000000000001",
      date: "2026-09-15T03:00:00.000Z",
      description: "PIX RECEBIDO EMPRESA FIXTURE",
      type: "CREDIT",
      amount: 8500,
      currencyCode: "BRL",
      category: "Salary",
      paymentData: {
        payer: { documentNumber: { value: "12.345.678/0001-95", type: "CNPJ" } },
        receiver: null,
      },
    },
    {
      id: "c1000000-0000-4000-8000-000000000002",
      accountId: "a1000000-0000-4000-8000-000000000001",
      date: "2026-09-16T03:00:00.000Z",
      description: "PIX ENVIADO CONDOMINIO",
      type: "DEBIT",
      amount: -980.5,
      currencyCode: "BRL",
      category: "Housing",
      paymentData: {
        payer: null,
        receiver: { documentNumber: { value: "98.765.432/0001-10", type: "CNPJ" } },
      },
    },
    {
      id: "c1000000-0000-4000-8000-000000000003",
      accountId: "a1000000-0000-4000-8000-000000000001",
      date: "2026-09-17T03:00:00.000Z",
      description: "COMPRA CARTAO MERCADO",
      type: "DEBIT",
      amount: -212.3,
      currencyCode: "BRL",
      category: "Groceries",
      paymentData: null,
    },
  ],
};

// The Reserva averages fixed costs over the six months before the household's
// current month, so these are dated relative to `now` instead of pinned: two
// to four months back stays inside that window whatever day the suite runs,
// even when UTC and the household's time zone sit in different months.
function reservaFixedCosts(now: Date): PluggyTransaction[] {
  return [2, 3, 4].map((monthsBack) => ({
    id: `c3000000-0000-4000-8000-00000000000${String(monthsBack)}`,
    accountId: FAKE_RESERVA_CHECKING_ACCOUNT,
    date: new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 10, 15),
    ).toISOString(),
    description: "PIX ENVIADO CONDOMINIO",
    type: "DEBIT",
    amount: -1500,
    currencyCode: "BRL",
    category: "Housing",
    paymentData: null,
  }));
}

function reconnectedId(id: string): string {
  return `${id.slice(0, 1)}9${id.slice(2)}`;
}

function reconnected<Row extends { id: string; itemId: string }>(rows: Row[] = []): Row[] {
  return rows.map((row) => ({
    ...row,
    id: reconnectedId(row.id),
    itemId: FAKE_ITEM_BANCO_RECONNECTED,
  }));
}

FAKE_ITEMS[FAKE_ITEM_BANCO_RECONNECTED] = {
  id: FAKE_ITEM_BANCO_RECONNECTED,
  connector: { id: 601, name: "Banco Fixture" },
  status: "UPDATED",
  lastUpdatedAt: "2026-09-18T09:16:00.000Z",
};
FAKE_ACCOUNTS[FAKE_ITEM_BANCO_RECONNECTED] = reconnected(FAKE_ACCOUNTS[FAKE_ITEM_BANCO_FIXTURE]);
FAKE_INVESTMENTS[FAKE_ITEM_BANCO_RECONNECTED] = reconnected(
  FAKE_INVESTMENTS[FAKE_ITEM_BANCO_FIXTURE],
);
for (const [accountId, rows] of Object.entries(FAKE_TRANSACTIONS)) {
  FAKE_TRANSACTIONS[reconnectedId(accountId)] = rows.map((row) => ({
    ...row,
    id: reconnectedId(row.id),
    accountId: reconnectedId(accountId),
  }));
}

export function fakeTransactionsFor(accountId: string, now: Date): PluggyTransaction[] {
  if (accountId === FAKE_RESERVA_CHECKING_ACCOUNT) {
    return reservaFixedCosts(now);
  }
  return FAKE_TRANSACTIONS[accountId] ?? [];
}
