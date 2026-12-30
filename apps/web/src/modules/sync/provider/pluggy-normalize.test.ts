import { describe, expect, it } from "vitest";

import { ProviderResponseShapeError } from "./provider";

import { createDocumentHasher } from "../document-hash";
import {
  FAKE_ACCOUNTS,
  FAKE_HOLDER_DOCUMENT,
  FAKE_INVESTMENTS,
  FAKE_ITEM_BANCO_FIXTURE,
  FAKE_ITEM_CORRETORA_FIXTURE,
  FAKE_ITEMS,
  FAKE_TRANSACTIONS,
} from "./fake-fixtures";
import {
  normalizeAccount,
  normalizeInvestment,
  normalizeItem,
  normalizeTransaction,
} from "./pluggy-normalize";
import { pluggyInvestmentSchema, pluggyTransactionSchema } from "./pluggy-schemas";
import type { PluggyInvestment } from "./pluggy-schemas";

const hasher = createDocumentHasher("unit-test-document-hash-key-with-32-chars!!");
const bancoAccounts = FAKE_ACCOUNTS[FAKE_ITEM_BANCO_FIXTURE] ?? [];
const bancoInvestments = FAKE_INVESTMENTS[FAKE_ITEM_BANCO_FIXTURE] ?? [];

function requireAt<T>(list: T[], index: number): T {
  const value = list[index];
  if (value === undefined) {
    throw new Error(`fixture index ${String(index)} is missing`);
  }
  return value;
}

describe("normalizeItem", () => {
  it("reads the institution from the connector", () => {
    const item = FAKE_ITEMS[FAKE_ITEM_BANCO_FIXTURE];
    if (!item) throw new Error("fixture missing");
    expect(normalizeItem(item)).toEqual({
      providerItemId: FAKE_ITEM_BANCO_FIXTURE,
      institutionName: "Banco Fixture",
      institutionProviderId: "601",
      lastUpdatedAt: new Date("2026-09-18T09:10:00.000Z"),
      needsReauthorization: false,
      isUpdating: false,
    });
  });

  it.each(["LOGIN_ERROR", " login_error "])(
    "says an item with status %j needs reauthorization",
    (status) => {
      const item = { id: "x", connector: { id: 1, name: "N" }, status, lastUpdatedAt: null };
      expect(normalizeItem(item).needsReauthorization).toBe(true);
    },
  );

  it("reads an unparseable lastUpdatedAt as unknown", () => {
    const item = {
      id: "x",
      connector: { id: 1, name: "N" },
      status: "UPDATED",
      lastUpdatedAt: "not-a-date",
    };
    expect(normalizeItem(item).lastUpdatedAt).toBeNull();
  });

  it("keeps a never-synced item's lastUpdatedAt null", () => {
    expect(
      normalizeItem({
        id: "x",
        connector: { id: 1, name: "N" },
        status: "UPDATING",
        lastUpdatedAt: null,
      }).lastUpdatedAt,
    ).toBeNull();
  });
});

describe("normalizeAccount", () => {
  it("maps a checking account to integer centavos with a hashed holder document", () => {
    const normalized = normalizeAccount(requireAt(bancoAccounts, 0), hasher);
    expect(normalized).toEqual({
      providerAccountId: "a1000000-0000-4000-8000-000000000001",
      providerItemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "checking",
      productType: null,
      name: "Conta corrente",
      balanceCentavos: 123456,
      currency: "BRL",
      holderDocumentHash: hasher(FAKE_HOLDER_DOCUMENT),
      holderIsCompany: false,
      ratePpm: null,
      spreadPpm: null,
      rateType: null,
      dueDate: null,
      acquisitionDate: null,
      issuerName: null,
      issuerCnpj: null,
    });
    expect(JSON.stringify(normalized)).not.toContain("123456789");
  });

  it("maps savings and credit cards by subtype", () => {
    expect(normalizeAccount(requireAt(bancoAccounts, 1), hasher)?.type).toBe("savings");
    expect(normalizeAccount(requireAt(bancoAccounts, 2), hasher)).toMatchObject({
      type: "credit_card",
      balanceCentavos: 35010,
    });
  });

  it("keeps a foreign-currency account's currency instead of converting", () => {
    expect(normalizeAccount(requireAt(bancoAccounts, 3), hasher)).toMatchObject({
      currency: "USD",
      balanceCentavos: 12000,
    });
  });

  it("leaves the holder hash null when the provider gives no document", () => {
    expect(
      normalizeAccount({ ...requireAt(bancoAccounts, 0), taxNumber: null }, hasher)
        ?.holderDocumentHash,
    ).toBeNull();
  });

  it.each([
    ["12.345.678/0001-95", true],
    ["12345678000195", true],
    [FAKE_HOLDER_DOCUMENT, false],
    [null, false],
  ])("tells a company's document from a person's (%s)", (taxNumber, holderIsCompany) => {
    expect(
      normalizeAccount({ ...requireAt(bancoAccounts, 0), taxNumber }, hasher)?.holderIsCompany,
    ).toBe(holderIsCompany);
  });

  it("skips an account whose subtype Feudo does not model", () => {
    expect(
      normalizeAccount({ ...requireAt(bancoAccounts, 0), subtype: "PREPAID_CARD" }, hasher),
    ).toBeNull();
  });

  it("raises ProviderResponseShapeError when the normalized shape is invalid", () => {
    expect(() =>
      normalizeAccount({ ...requireAt(bancoAccounts, 0), currencyCode: "reais" }, hasher),
    ).toThrow(ProviderResponseShapeError);
  });
});

describe("normalizeInvestment", () => {
  it("maps a CDB quoted as a percentage of CDI, with its dates as ISO dates", () => {
    expect(normalizeInvestment(requireAt(bancoInvestments, 0))).toEqual({
      providerAccountId: "b1000000-0000-4000-8000-000000000001",
      providerItemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "investment",
      productType: "CDB",
      name: "CDB Fixture 110% CDI",
      balanceCentavos: 1025075,
      currency: "BRL",
      holderDocumentHash: null,
      holderIsCompany: false,
      ratePpm: 1_100_000,
      spreadPpm: null,
      rateType: "percentage_of_cdi",
      dueDate: "2028-01-15",
      acquisitionDate: "2025-02-01",
      issuerName: null,
      issuerCnpj: null,
    });
  });

  it("keeps an unknown acquisition date null rather than inventing one", () => {
    expect(normalizeInvestment(requireAt(bancoInvestments, 1)).acquisitionDate).toBeNull();
  });

  it("classifies Tesouro Selic's SELIC index as other, resolved by product type later", () => {
    const treasury = requireAt(FAKE_INVESTMENTS[FAKE_ITEM_CORRETORA_FIXTURE] ?? [], 0);
    expect(normalizeInvestment(treasury)).toMatchObject({
      productType: "TREASURY",
      rateType: "other",
      ratePpm: 1_000_000,
    });
  });

  it("uses the fixed annual rate for a prefixed instrument", () => {
    const prefixed: PluggyInvestment = {
      ...requireAt(bancoInvestments, 0),
      rate: null,
      rateType: "PRE",
      fixedAnnualRate: 12.5,
    };
    expect(normalizeInvestment(prefixed)).toMatchObject({
      rateType: "fixed_annual",
      ratePpm: 125_000,
    });
  });

  it("infers fixed annual when only fixedAnnualRate is present", () => {
    const prefixed: PluggyInvestment = {
      ...requireAt(bancoInvestments, 0),
      rate: null,
      rateType: null,
      fixedAnnualRate: 10,
    };
    expect(normalizeInvestment(prefixed)).toMatchObject({
      rateType: "fixed_annual",
      ratePpm: 100_000,
    });
  });

  const fixedIncome = (
    fields: Pick<PluggyInvestment, "rate" | "rateType" | "fixedAnnualRate">,
  ): PluggyInvestment => ({ ...requireAt(bancoInvestments, 0), ...fields });

  it.each([
    ["100% CDI + 5%", 100, 5, 1_000_000, 50_000],
    ["30% CDI + 10,5%", 30, 10.5, 300_000, 105_000],
    ["110% CDI", 110, null, 1_100_000, null],
    ["110% CDI with a zero fixed part", 110, 0, 1_100_000, null],
  ])(
    "reads %s as a share of CDI with its fixed spread",
    (_name, rate, fixed, ratePpm, spreadPpm) => {
      expect(
        normalizeInvestment(fixedIncome({ rate, rateType: "CDI", fixedAnnualRate: fixed })),
      ).toMatchObject({ rateType: "percentage_of_cdi", ratePpm, spreadPpm });
    },
  );

  it("leaves a CDI position with no percentage unknown, spread included", () => {
    expect(
      normalizeInvestment(fixedIncome({ rate: null, rateType: "CDI", fixedAnnualRate: 5 })),
    ).toMatchObject({ rateType: "percentage_of_cdi", ratePpm: null, spreadPpm: null });
  });

  it.each([
    ["IPCA + 10%", 100, 10, 100_000],
    ["IPCA + 6,2% with no percentage", null, 6.2, 62_000],
  ])("reads %s from the fixed annual part", (_name, rate, fixed, ratePpm) => {
    expect(
      normalizeInvestment(fixedIncome({ rate, rateType: "IPCA", fixedAnnualRate: fixed })),
    ).toMatchObject({ rateType: "inflation_linked", ratePpm, spreadPpm: null });
  });

  it.each([
    ["a percentage of IPCA other than 100", 120, 6],
    ["no fixed part", 100, null],
    ["a fixed part in exponential notation", 100, 1e-7],
  ])("does not guess an IPCA rate from %s", (_name, rate, fixed) => {
    expect(
      normalizeInvestment(fixedIncome({ rate, rateType: "IPCA", fixedAnnualRate: fixed })),
    ).toMatchObject({ rateType: "inflation_linked", ratePpm: null, spreadPpm: null });
  });

  it("gives a fund with no rate at all none", () => {
    const fund: PluggyInvestment = {
      id: "f1",
      itemId: FAKE_ITEM_BANCO_FIXTURE,
      type: "MUTUAL_FUND",
      subtype: null,
      name: "Fundo Fixture",
      balance: 100,
      currencyCode: "brl",
      rate: null,
      rateType: null,
      fixedAnnualRate: null,
      dueDate: null,
      purchaseDate: null,
    };
    expect(normalizeInvestment(fund)).toMatchObject({
      productType: "MUTUAL_FUND",
      rateType: null,
      ratePpm: null,
      spreadPpm: null,
      currency: "BRL",
    });
  });
});

describe("normalizeInvestment issuer", () => {
  const withIssuer = (issuer: unknown, issuerCNPJ: unknown) =>
    normalizeInvestment(
      pluggyInvestmentSchema.parse({ ...requireAt(bancoInvestments, 0), issuer, issuerCNPJ }),
    );

  it("keeps the issuer's name and the digits of its CNPJ", () => {
    expect(withIssuer(" BANCO BTG PACTUAL S.A. ", "30.306.294/0001-45")).toMatchObject({
      issuerName: "BANCO BTG PACTUAL S.A.",
      issuerCnpj: "30306294000145",
    });
  });

  it.each([
    ["absent", undefined, undefined],
    ["null", null, null],
    ["blank", "   ", ""],
    ["of the wrong kind", { name: "x" }, 30306294000145],
    ["not a CNPJ", "\u0000", "30306294"],
    ["a CNPJ with letters", "", "30306294000145x"],
  ])("is null, without failing the sync, when %s", (_case, issuer, cnpj) => {
    expect(withIssuer(issuer, cnpj)).toMatchObject({ issuerName: null, issuerCnpj: null });
  });
});

describe("normalizeTransaction", () => {
  const transactions = FAKE_TRANSACTIONS["a1000000-0000-4000-8000-000000000001"] ?? [];

  it("hashes the payer of a credit as the counterpart", () => {
    expect(normalizeTransaction(requireAt(transactions, 0), hasher, "BRL")).toEqual({
      providerTransactionId: "c1000000-0000-4000-8000-000000000001",
      providerAccountId: "a1000000-0000-4000-8000-000000000001",
      date: "2026-09-15",
      occurredAt: new Date("2026-09-15T03:00:00.000Z"),
      amountCentavos: 850000,
      currency: "BRL",
      description: "PIX RECEBIDO EMPRESA FIXTURE",
      providerCategory: "Salary",
      type: "credit",
      counterpartType: "cnpj",
      counterpartDocumentHash: hasher("12345678000195"),
    });
  });

  it("hashes the receiver of a debit as the counterpart", () => {
    expect(normalizeTransaction(requireAt(transactions, 1), hasher, "BRL")).toMatchObject({
      type: "debit",
      amountCentavos: -98050,
      counterpartType: "cnpj",
      counterpartDocumentHash: hasher("98765432000110"),
    });
  });

  it("leaves the counterpart null when there is no payment data", () => {
    expect(normalizeTransaction(requireAt(transactions, 2), hasher, "BRL")).toMatchObject({
      counterpartType: null,
      counterpartDocumentHash: null,
    });
  });

  // The shape production actually answers with: Pluggy nulls a counterpart it
  // does not have rather than leaving the key out, and it nulls the document
  // of a counterpart whose owner it could not read.
  const discardedCounterparts: [string, "CREDIT" | "DEBIT", unknown][] = [
    ["a nulled payer and receiver", "CREDIT", { payer: null, receiver: null }],
    [
      "a counterpart with no document",
      "DEBIT",
      { payer: null, receiver: { documentNumber: null } },
    ],
    [
      "a document with no value",
      "CREDIT",
      { payer: { documentNumber: { value: null, type: null } }, receiver: null },
    ],
    [
      "a document type it does not know",
      "DEBIT",
      { payer: null, receiver: { documentNumber: { value: "X1234567", type: "PASSPORT" } } },
    ],
  ];

  // ADR-0003 (amended #16): each installment is its own Pluggy transaction
  // dated and sized as itself; creditCardMetadata's purchaseDate and
  // totalAmount describe the original purchase, which Feudo ignores on
  // purpose so the installment counts on the month it actually bills.
  it("keeps an installment's own date and amount, ignoring creditCardMetadata's purchase date and total", () => {
    const installment = pluggyTransactionSchema.parse({
      id: "tx-installment-2-of-2",
      accountId: "acc-card",
      date: "2020-10-14T00:00:00.000Z",
      description: "COMPRA PARCELADA 2/2",
      type: "DEBIT",
      amount: 159.2,
      currencyCode: "BRL",
      paymentData: null,
      creditCardMetadata: {
        totalAmount: 320,
        totalInstallments: 2,
        installmentNumber: 2,
        purchaseDate: "2020-09-14T00:00:00.000Z",
        billId: "bill-fixture-1",
        billForecastDate: "2020-10",
      },
    });

    expect(normalizeTransaction(installment, hasher, "BRL")).toMatchObject({
      date: "2020-10-14",
      occurredAt: null,
      amountCentavos: 15920,
      type: "debit",
    });
  });

  it.each(discardedCounterparts)(
    "reads %s without refusing the transaction",
    (_label, transactionType, paymentData) => {
      const transaction = pluggyTransactionSchema.parse({
        id: "tx-null-counterpart",
        accountId: "acc-1",
        date: "2026-09-02T00:00:00.000Z",
        description: "Compra no cartao",
        type: transactionType,
        amount: 42.5,
        currencyCode: "BRL",
        paymentData,
      });
      expect(normalizeTransaction(transaction, hasher, "BRL")).toMatchObject({
        providerTransactionId: "tx-null-counterpart",
        counterpartType: null,
        counterpartDocumentHash: null,
      });
    },
  );

  // A provider timestamp with no time-zone meaning (Pluggy's midnight-UTC
  // stand-in for "just a date") must not masquerade as a real instant: the
  // ledger would localize it to the previous day west of UTC.
  it("treats an exact midnight-UTC timestamp as a plain date, not an instant", () => {
    const transaction = pluggyTransactionSchema.parse({
      id: "tx-midnight-utc",
      accountId: "acc-1",
      date: "2026-09-02T00:00:00.000Z",
      description: "Compra",
      type: "DEBIT",
      amount: 10,
      currencyCode: "BRL",
      paymentData: null,
    });
    expect(normalizeTransaction(transaction, hasher, "BRL").occurredAt).toBeNull();
  });

  it("treats a midnight-UTC timestamp spelled with an explicit +00:00 offset as a plain date", () => {
    const transaction = pluggyTransactionSchema.parse({
      id: "tx-midnight-offset",
      accountId: "acc-1",
      date: "2026-09-02T00:00:00+00:00",
      description: "Compra",
      type: "DEBIT",
      amount: 10,
      currencyCode: "BRL",
      paymentData: null,
    });
    expect(normalizeTransaction(transaction, hasher, "BRL").occurredAt).toBeNull();
  });

  it("treats a midnight-UTC timestamp with microsecond precision as a plain date", () => {
    const transaction = pluggyTransactionSchema.parse({
      id: "tx-midnight-microseconds",
      accountId: "acc-1",
      date: "2026-09-02T00:00:00.000000Z",
      description: "Compra",
      type: "DEBIT",
      amount: 10,
      currencyCode: "BRL",
      paymentData: null,
    });
    expect(normalizeTransaction(transaction, hasher, "BRL").occurredAt).toBeNull();
  });

  it("treats a bare YYYY-MM-DD date as a plain date, not an instant", () => {
    const transaction = pluggyTransactionSchema.parse({
      id: "tx-bare-date",
      accountId: "acc-1",
      date: "2026-09-02",
      description: "Compra",
      type: "DEBIT",
      amount: 10,
      currencyCode: "BRL",
      paymentData: null,
    });
    expect(normalizeTransaction(transaction, hasher, "BRL")).toMatchObject({
      date: "2026-09-02",
      occurredAt: null,
    });
  });

  it("keeps a non-midnight timestamp as the instant it names", () => {
    const pixAt2330SaoPauloOn31August = "2026-09-01T02:30:00.000Z";
    const transaction = pluggyTransactionSchema.parse({
      id: "tx-late-night-pix",
      accountId: "acc-1",
      date: pixAt2330SaoPauloOn31August,
      description: "Pix enviado",
      type: "DEBIT",
      amount: 10,
      currencyCode: "BRL",
      paymentData: null,
    });
    expect(normalizeTransaction(transaction, hasher, "BRL")).toMatchObject({
      date: "2026-09-01",
      occurredAt: new Date(pixAt2330SaoPauloOn31August),
    });
  });
});

describe("normalizeTransaction in another currency than the account's", () => {
  const purchase = (overrides: Record<string, unknown>) =>
    pluggyTransactionSchema.parse({
      id: "tx-international",
      accountId: "acc-1",
      date: "2026-09-02",
      description: "Compra internacional",
      type: "DEBIT",
      amount: -20,
      currencyCode: "USD",
      ...overrides,
    });

  it("stores the amount in the account's currency, keeping the original sign", () => {
    expect(
      normalizeTransaction(purchase({ amountInAccountCurrency: 108.4 }), hasher, "BRL"),
    ).toMatchObject({ amountCentavos: -10840, currency: "BRL" });
    expect(
      normalizeTransaction(
        purchase({ amount: 20, amountInAccountCurrency: -108.4 }),
        hasher,
        "BRL",
      ),
    ).toMatchObject({ amountCentavos: 10840, currency: "BRL" });
  });

  it.each([undefined, null, 0])(
    "keeps the original amount and currency when the converted one is %s",
    (amountInAccountCurrency) => {
      expect(
        normalizeTransaction(purchase({ amountInAccountCurrency }), hasher, "BRL"),
      ).toMatchObject({ amountCentavos: -2000, currency: "USD" });
    },
  );

  it("uses the amount itself when the currencies match", () => {
    expect(
      normalizeTransaction(purchase({ amountInAccountCurrency: 99 }), hasher, "USD"),
    ).toMatchObject({ amountCentavos: -2000, currency: "USD" });
  });
});

describe("rate indexes", () => {
  it.each(["IGPM", "IGP-M"])("does not treat %s as inflation-linked like IPCA", (rateType) => {
    const fixture = requireAt(bancoInvestments, 0);
    expect(normalizeInvestment({ ...fixture, rateType }).rateType).toBe("other");
  });
});
