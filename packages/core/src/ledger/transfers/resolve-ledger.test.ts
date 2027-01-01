import { describe, expect, it } from "vitest";
import type { CategorizationRule } from "../categories/categorize";
import type { KindContext } from "../categories/kinds";
import { calculationStarts } from "../calculation-starts";
import type { TransactionLink } from "./links";
import { resolveLedger, type LedgerContext, type LedgerTransaction } from "./resolve-ledger";

function transaction(overrides: Partial<LedgerTransaction> = {}): LedgerTransaction {
  return {
    id: "t1",
    accountId: "checking-1",
    accountType: "checking",
    date: "2026-09-25",
    amountCentavos: 50000,
    currency: "BRL",
    type: "debit",
    counterpartDocumentHash: null,
    counterpartType: null,
    accountHolderDocumentHash: null,
    description: "COMPRA CARTAO MERCADO",
    providerCategory: null,
    manual: null,
    transferMark: null,
    ...overrides,
  };
}

function context(overrides: Partial<LedgerContext> = {}): LedgerContext {
  const kinds: KindContext = { overrides: new Map(), householdSubcategories: new Map() };
  return {
    rules: [],
    kinds,
    holderDocumentHashes: new Set(),
    links: [],
    starts: calculationStarts({ householdStart: null, ownStarts: new Map(), accounts: [] }),
    ...overrides,
  };
}

function link(overrides: Partial<TransactionLink> = {}): TransactionLink {
  return {
    debitTransactionId: "d1",
    creditTransactionId: "c1",
    kind: "offset",
    ...overrides,
  };
}

function rule(overrides: Partial<CategorizationRule> = {}): CategorizationRule {
  return {
    id: "rule-1",
    pattern: "MERCADO",
    direction: null,
    amount: null,
    subcategory: { type: "product", id: "food.groceries" },
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

describe("resolveLedger precedence", () => {
  it("applies an amount-bound rule only to transactions of that amount and currency", () => {
    const resolved = resolveLedger(
      [
        transaction({ id: "same", description: "PIX JOAO SILVA", amountCentavos: -150000 }),
        transaction({ id: "other", description: "PIX JOAO SILVA", amountCentavos: -4200 }),
        transaction({
          id: "dollars",
          description: "PIX JOAO SILVA",
          amountCentavos: -150000,
          currency: "USD",
        }),
      ],
      context({
        rules: [
          rule({
            id: "rent",
            pattern: "PIX JOAO SILVA",
            amount: { amountCentavos: 150000, currency: "BRL" },
            subcategory: { type: "product", id: "housing.rent" },
          }),
        ],
      }),
    );

    expect(resolved.map((row) => [row.id, row.categorization?.ruleId ?? null])).toEqual([
      ["same", "rent"],
      ["other", null],
      ["dollars", null],
    ]);
  });

  it("treats mark === true as an internal transfer regardless of the base categorization", () => {
    const [resolved] = resolveLedger(
      [transaction({ id: "t1", transferMark: true, providerCategory: "Groceries" })],
      context(),
    );
    expect(resolved).toEqual({
      id: "t1",
      categorization: {
        subcategory: { type: "product", id: "transfers.own-accounts" },
        source: "internal_transfer",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: { source: "mark" },
      link: null,
    });
  });

  it("clears a transfer categorization when mark === false, leaving it uncategorized", () => {
    const [resolved] = resolveLedger(
      [
        transaction({
          id: "t1",
          description: "PAGAMENTO FATURA CARTAO",
          transferMark: false,
        }),
      ],
      context(),
    );
    expect(resolved).toEqual({
      id: "t1",
      categorization: null,
      kind: null,
      internalTransfer: null,
      link: null,
    });
  });

  it("keeps a non-transfer categorization intact when mark === false", () => {
    const [resolved] = resolveLedger(
      [
        transaction({
          id: "t1",
          description: "COMPRA CARTAO MERCADO",
          providerCategory: "Groceries",
          transferMark: false,
        }),
      ],
      context(),
    );
    expect(resolved).toEqual({
      id: "t1",
      categorization: {
        subcategory: { type: "product", id: "food.groceries" },
        source: "provider",
        ruleId: null,
      },
      kind: "variable",
      internalTransfer: null,
      link: null,
    });
  });

  it("excludes a manually categorized non-transfer transaction from pairing", () => {
    const manual = { type: "household" as const, id: "custom-1" };
    const householdSubcategories: KindContext["householdSubcategories"] = new Map([
      ["custom-1", { id: "custom-1", categoryId: "shopping", name: "Presentes", kind: "variable" }],
    ]);
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit", manual });
    const credit = transaction({
      id: "c1",
      accountId: "card-1",
      accountType: "credit_card",
      type: "credit",
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ kinds: { overrides: new Map(), householdSubcategories } }),
    );
    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: { subcategory: manual, source: "manual", ruleId: null },
      kind: "variable",
      internalTransfer: null,
      link: null,
    });
    expect(resolvedCredit?.internalTransfer).toBeNull();
  });

  it("keeps a manual transfer categorization when the transaction gets paired", () => {
    const manual = { type: "product" as const, id: "investments.movements" as const };
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit", manual });
    const credit = transaction({
      id: "c1",
      accountId: "investment-1",
      accountType: "investment",
      type: "credit",
    });
    const [resolvedDebit] = resolveLedger([debit, credit], context());
    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: { subcategory: manual, source: "manual", ruleId: null },
      kind: "transfer",
      internalTransfer: { source: "pair", counterpartId: "c1", confirmed: false },
      link: null,
    });
  });

  it("forces kind transfer for a detected pair even when the household overrides transfers.own-accounts", () => {
    const kinds: KindContext = {
      overrides: new Map([["transfers.own-accounts", "fixed"]]),
      householdSubcategories: new Map(),
    };
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit" });
    const credit = transaction({ id: "c1", accountId: "checking-2", type: "credit" });
    const [resolvedDebit] = resolveLedger([debit, credit], context({ kinds }));
    expect(resolvedDebit?.kind).toBe("transfer");
    expect(resolvedDebit?.categorization).toEqual({
      subcategory: { type: "product", id: "transfers.own-accounts" },
      source: "internal_transfer",
      ruleId: null,
    });
  });

  it("pairs a card-bill payment with the card's credit and categorizes both as transfers.card-bill", () => {
    const debit = transaction({
      id: "d1",
      accountId: "checking-1",
      accountType: "checking",
      type: "debit",
      description: "PAGAMENTO FATURA CARTAO",
    });
    const credit = transaction({
      id: "c1",
      accountId: "card-1",
      accountType: "credit_card",
      type: "credit",
      description: "PAGAMENTO RECEBIDO",
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger([debit, credit], context());

    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: {
        subcategory: { type: "product", id: "transfers.card-bill" },
        source: "default",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: { source: "pair", counterpartId: "c1", confirmed: false },
      link: null,
    });
    expect(resolvedCredit).toEqual({
      id: "c1",
      categorization: {
        subcategory: { type: "product", id: "transfers.card-bill" },
        source: "internal_transfer",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: { source: "pair", counterpartId: "d1", confirmed: false },
      link: null,
    });
  });

  it("categorizes an unpaired, unmarked transaction as usual", () => {
    const [resolved] = resolveLedger(
      [
        transaction({
          id: "t1",
          description: "PIX ENVIADO CONDOMINIO RESIDENCIAL",
          providerCategory: "Transfers",
        }),
      ],
      context({
        rules: [
          rule({ pattern: "CONDOMINIO", subcategory: { type: "product", id: "housing.condo" } }),
        ],
      }),
    );
    expect(resolved).toEqual({
      id: "t1",
      categorization: {
        subcategory: { type: "product", id: "housing.condo" },
        source: "rule",
        ruleId: "rule-1",
      },
      kind: "fixed",
      internalTransfer: null,
      link: null,
    });
  });

  it("uses the paired counterpart's account type for a mark on an account that is not itself a card", () => {
    const marked = transaction({
      id: "d1",
      accountId: "checking-1",
      accountType: "checking",
      type: "debit",
      transferMark: true,
    });
    const cardCredit = transaction({
      id: "c1",
      accountId: "card-1",
      accountType: "credit_card",
      type: "credit",
    });
    const [resolvedMarked] = resolveLedger([marked, cardCredit], context());
    expect(resolvedMarked?.categorization).toEqual({
      subcategory: { type: "product", id: "transfers.card-bill" },
      source: "internal_transfer",
      ruleId: null,
    });
  });

  it("forces both legs of a confirmed offset link into transfers.pass-through", () => {
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit" });
    const credit = transaction({
      id: "c1",
      accountId: "checking-1",
      type: "credit",
      providerCategory: "Groceries",
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ links: [link()] }),
    );
    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: {
        subcategory: { type: "product", id: "transfers.pass-through" },
        source: "link",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: null,
      link: { counterpartId: "c1", kind: "offset" },
    });
    expect(resolvedCredit).toEqual({
      id: "c1",
      categorization: {
        subcategory: { type: "product", id: "transfers.pass-through" },
        source: "link",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: null,
      link: { counterpartId: "d1", kind: "offset" },
    });
  });

  it("changes nothing about categorization or kind for a confirmed funding link, only annotating it", () => {
    const debit = transaction({
      id: "d1",
      accountId: "checking-1",
      type: "debit",
      description: "COMPRA CARTAO MERCADO",
      providerCategory: "Groceries",
    });
    const credit = transaction({
      id: "c1",
      accountId: "checking-1",
      type: "credit",
      providerCategory: "Yields",
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ links: [link({ kind: "funding" })] }),
    );
    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: {
        subcategory: { type: "product", id: "food.groceries" },
        source: "provider",
        ruleId: null,
      },
      kind: "variable",
      internalTransfer: null,
      link: { counterpartId: "c1", kind: "funding" },
    });
    expect(resolvedCredit?.internalTransfer).toBeNull();
    expect(resolvedCredit?.link).toEqual({ counterpartId: "d1", kind: "funding" });
  });

  it("lets an internal-transfer mark win over a confirmed offset link", () => {
    const debit = transaction({
      id: "d1",
      accountId: "checking-1",
      type: "debit",
      transferMark: true,
    });
    const credit = transaction({ id: "c1", accountId: "checking-1", type: "credit" });
    const [resolvedDebit] = resolveLedger([debit, credit], context({ links: [link()] }));
    expect(resolvedDebit?.categorization).toEqual({
      subcategory: { type: "product", id: "transfers.own-accounts" },
      source: "internal_transfer",
      ruleId: null,
    });
    expect(resolvedDebit?.internalTransfer).toEqual({ source: "mark" });
    expect(resolvedDebit?.link).toEqual({ counterpartId: "c1", kind: "offset" });
  });

  it("lets a confirmed offset link win over a false internal-transfer mark on the debit leg", () => {
    const debit = transaction({
      id: "d1",
      accountId: "checking-1",
      type: "debit",
      transferMark: false,
    });
    const credit = transaction({ id: "c1", accountId: "checking-1", type: "credit" });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ links: [link()] }),
    );
    expect(resolvedDebit).toEqual({
      id: "d1",
      categorization: {
        subcategory: { type: "product", id: "transfers.pass-through" },
        source: "link",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: null,
      link: { counterpartId: "c1", kind: "offset" },
    });
    expect(resolvedCredit?.kind).toBe("transfer");
    expect(resolvedCredit?.link).toEqual({ counterpartId: "d1", kind: "offset" });
  });

  it("lets a confirmed offset link win over a false internal-transfer mark on the credit leg", () => {
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit" });
    const credit = transaction({
      id: "c1",
      accountId: "checking-1",
      type: "credit",
      transferMark: false,
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ links: [link()] }),
    );
    expect(resolvedCredit).toEqual({
      id: "c1",
      categorization: {
        subcategory: { type: "product", id: "transfers.pass-through" },
        source: "link",
        ruleId: null,
      },
      kind: "transfer",
      internalTransfer: null,
      link: { counterpartId: "d1", kind: "offset" },
    });
    expect(resolvedDebit?.kind).toBe("transfer");
    expect(resolvedDebit?.link).toEqual({ counterpartId: "c1", kind: "offset" });
  });

  it("lets a confirmed offset link win over a false internal-transfer mark on both legs", () => {
    const debit = transaction({
      id: "d1",
      accountId: "checking-1",
      type: "debit",
      transferMark: false,
    });
    const credit = transaction({
      id: "c1",
      accountId: "checking-1",
      type: "credit",
      transferMark: false,
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit],
      context({ links: [link()] }),
    );
    expect(resolvedDebit?.categorization).toEqual({
      subcategory: { type: "product", id: "transfers.pass-through" },
      source: "link",
      ruleId: null,
    });
    expect(resolvedCredit?.categorization).toEqual({
      subcategory: { type: "product", id: "transfers.pass-through" },
      source: "link",
      ruleId: null,
    });
    expect(resolvedDebit?.kind).toBe("transfer");
    expect(resolvedCredit?.kind).toBe("transfer");
  });

  it("ignores a link whose two transactions are not both present in the input", () => {
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit" });
    const [resolvedDebit] = resolveLedger([debit], context({ links: [link()] }));
    expect(resolvedDebit?.link).toBeNull();
    expect(resolvedDebit?.categorization).toBeNull();
  });

  it("excludes a linked transaction, either kind, from automatic pairing", () => {
    const debit = transaction({ id: "d1", accountId: "checking-1", type: "debit" });
    const credit = transaction({ id: "c1", accountId: "checking-2", type: "credit" });
    const unrelatedDebit = transaction({
      id: "d2",
      accountId: "checking-2",
      type: "debit",
      amountCentavos: 50000,
    });
    const [resolvedDebit, resolvedCredit] = resolveLedger(
      [debit, credit, unrelatedDebit],
      context({ links: [link({ kind: "funding" })] }),
    );
    expect(resolvedDebit?.internalTransfer).toBeNull();
    expect(resolvedCredit?.internalTransfer).toBeNull();
  });

  it("preserves order and length of the input", () => {
    const transactions = [
      transaction({ id: "a" }),
      transaction({ id: "b", type: "credit" }),
      transaction({ id: "c" }),
    ];
    const resolved = resolveLedger(transactions, context());
    expect(resolved.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});

describe("resolveLedger and generic rules", () => {
  it("never applies a stored pattern made only of operation words", () => {
    const [resolved] = resolveLedger(
      [transaction({ description: "Transferência enviada pelo Pix ACME" })],
      context({ rules: [rule({ pattern: "TRANSFERENCIA ENVIADA PELO PIX", direction: "debit" })] }),
    );
    expect(resolved?.categorization).toBeNull();
  });
});

describe("resolveLedger pairing of spending", () => {
  const credit = transaction({
    id: "c1",
    accountId: "checking-2",
    type: "credit",
    description: "Pix recebido",
  });

  it("never pairs a card purchase", () => {
    const purchase = transaction({
      id: "d1",
      accountId: "card-1",
      accountType: "credit_card",
      description: "LOJA EXEMPLO",
    });
    const resolved = resolveLedger([purchase, credit], context());
    expect(resolved.map((row) => row.internalTransfer)).toEqual([null, null]);
  });

  it("pairs a card debit the member marked", () => {
    const marked = transaction({
      id: "d1",
      accountId: "card-1",
      accountType: "credit_card",
      transferMark: true,
    });
    const [resolved] = resolveLedger([marked, credit], context());
    expect(resolved?.internalTransfer).toEqual({ source: "mark" });
    expect(resolveLedger([marked, credit], context())[1]?.internalTransfer).toEqual({
      source: "pair",
      counterpartId: "d1",
      confirmed: false,
    });
  });

  it.each([
    { description: "SUPERMERCADO EXEMPLO" },
    { description: "LOJA EXEMPLO", providerCategory: "Groceries" },
    { description: "MERCADO EXEMPLO" },
  ])("leaves known spending unpaired without a confirming document: %o", (overrides) => {
    const resolved = resolveLedger(
      [transaction({ id: "d1", ...overrides }), credit],
      context({ rules: [rule()] }),
    );
    expect(resolved[0]?.kind).toBe("variable");
    expect(resolved.map((row) => row.internalTransfer)).toEqual([null, null]);
  });

  it.each([
    { counterpartDocumentHash: null, pairedWith: [null, null] },
    { counterpartDocumentHash: "holder", pairedWith: ["pair", "pair"] },
  ])(
    "pairs recognized income with a plain debit only on a document: %o",
    ({ counterpartDocumentHash, pairedWith }) => {
      const salary = transaction({
        id: "c1",
        accountId: "checking-2",
        type: "credit",
        description: "EMPRESA EXEMPLO",
        providerCategory: "Salary",
      });
      const debit = transaction({
        id: "d1",
        description: "LOJA EXEMPLO",
        counterpartDocumentHash,
        counterpartType: counterpartDocumentHash === null ? null : "cpf",
      });
      const resolved = resolveLedger(
        [debit, salary],
        context({ holderDocumentHashes: new Set(["holder"]) }),
      );
      expect(resolved.map((row) => row.internalTransfer?.source ?? null)).toEqual(pairedWith);
    },
  );

  it("still pairs known spending when the document confirms it", () => {
    const [resolved] = resolveLedger(
      [
        transaction({
          id: "d1",
          description: "SUPERMERCADO EXEMPLO",
          counterpartDocumentHash: "holder",
          counterpartType: "cpf",
        }),
        credit,
      ],
      context({ holderDocumentHashes: new Set(["holder"]) }),
    );
    expect(resolved?.kind).toBe("transfer");
    expect(resolved?.internalTransfer).toEqual({
      source: "pair",
      counterpartId: "c1",
      confirmed: true,
    });
  });
});
