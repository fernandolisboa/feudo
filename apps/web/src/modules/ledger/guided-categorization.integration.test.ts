import { formatMoney, type SubcategoryRef } from "@feudo/core";
import { describe, expect, it } from "vitest";

import { listFinancialDataAccessForExport } from "@/modules/audit";
import { householdScope } from "@/modules/households";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers } from "@/modules/sync/test/with-two-users";

import { categorizeTransaction, deferCategorization } from "./categorization-service";
import {
  countUncategorizedTransactions,
  getGuidedCategorizationProps,
} from "./guided-categorization";
import { confirmLink, undoLink } from "./transaction-link-service";
import { transactionIdFor } from "./test/transaction-id-for";
import { t } from "./strings";

const NOW = new Date("2026-10-13T12:00:00.000Z");

function money(amountCentavos: number): string {
  return formatMoney({ amountCentavos, currency: "BRL" });
}

describe("guided categorization (integration)", () => {
  it("queues the household's uncategorized transactions, largest first, with suggestions from its own history", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "bakery-done",
            date: "2026-08-02",
            description: "EMPORIO DO ZE 0208",
            type: "debit",
            amountCentavos: -1500,
          }),
          seedTransaction({
            providerTransactionId: "bakery-open",
            date: "2026-09-02",
            description: "EMPORIO DO ZE 0209",
            type: "debit",
            amountCentavos: -1800,
          }),
          seedTransaction({
            providerTransactionId: "income-open",
            date: "2026-09-05",
            description: "TED RECEBIDA EMPRESA X",
            type: "credit",
            amountCentavos: 900000,
          }),
          seedTransaction({
            providerTransactionId: "too-old",
            date: "2026-02-01",
            description: "LOJA ANTIGA",
            type: "debit",
            amountCentavos: -999999,
          }),
        ],
      });
      await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "bakery-done"),
          subcategory: { type: "product", id: "food.groceries" },
          createRule: "off",
        },
        userA.session,
        db,
      );

      const props = await getGuidedCategorizationProps(userA.session, NOW);

      expect(props.sinceLabel).toBe("abril de 2026");
      expect(props.items.map((item) => item.description)).toEqual([
        "TED RECEBIDA EMPRESA X",
        "EMPORIO DO ZE 0209",
      ]);
      expect(props.items[0]?.suggestion).toMatchObject({
        value: "product:income.other",
        label: "Renda · Outras rendas",
      });
      expect(props.items[1]?.suggestion).toEqual({
        value: "product:food.groceries",
        label: "Alimentação · Mercado",
        reason: "1 transação com esta descrição já está em Alimentação · Mercado.",
        source: "history",
      });
      expect(props.items[1]?.pattern).toBe("EMPORIO DO ZE");
    });
  });

  it("prefers history of the same amount, and counts the pending ones that share it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const pix = (providerTransactionId: string, date: string, amountCentavos: number) =>
        seedTransaction({
          providerTransactionId,
          date,
          description: "PIX ENVIADO JOAO SILVA",
          type: "debit",
          amountCentavos,
        });
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          pix("rent-done", "2026-08-05", -150000),
          pix("lunch-done", "2026-08-10", -4200),
          pix("lunch-done-2", "2026-08-11", -4300),
          pix("rent-open", "2026-09-05", -150000),
          pix("rent-open-2", "2026-10-05", -150000),
          pix("odd-open", "2026-09-20", -9900),
          ...["1", "2"].map((suffix) =>
            seedTransaction({
              providerTransactionId: `zero-${suffix}`,
              date: `2026-09-2${suffix}`,
              description: "AJUSTE SEM VALOR",
              type: "debit",
              amountCentavos: 0,
            }),
          ),
        ],
      });
      for (const [id, subcategory] of [
        ["rent-done", "housing.rent"],
        ["lunch-done", "food.restaurants"],
        ["lunch-done-2", "food.restaurants"],
      ] as const) {
        await categorizeTransaction(
          {
            transactionId: await transactionIdFor(db, id),
            subcategory: { type: "product", id: subcategory },
            createRule: "off",
          },
          userA.session,
          db,
        );
      }

      const props = await getGuidedCategorizationProps(userA.session, NOW);

      expect(
        props.items.map((item) => [
          item.amountLabel,
          item.ruleAmountLabel,
          item.sameAmountCount,
          item.similarCount,
          item.suggestion?.reason ?? null,
        ]),
      ).toEqual([
        [
          money(-150000),
          money(150000),
          1,
          2,
          "1 transação com esta descrição e este valor já está em Moradia · Aluguel.",
        ],
        [
          money(-150000),
          money(150000),
          1,
          2,
          "1 transação com esta descrição e este valor já está em Moradia · Aluguel.",
        ],
        [money(-9900), money(9900), 0, 2, null],
        [money(0), null, 1, 1, null],
        [money(0), null, 1, 1, null],
      ]);
      expect(props.items.map((item) => item.noSuggestionReason)).toEqual([
        t.guided.suggestion.none,
        t.guided.suggestion.none,
        t.guided.suggestion.conflicting,
        t.guided.suggestion.none,
        t.guided.suggestion.none,
      ]);
    });
  });

  it("suggests no income for money coming into a card or reading as a refund, and says why", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        accounts: [
          seedAccount(),
          seedAccount({ providerAccountId: "card", type: "credit_card", name: "Cartão" }),
        ],
        transactions: [
          seedTransaction({
            providerTransactionId: "card-credit",
            providerAccountId: "card",
            date: "2026-09-07",
            description: "LOJA EXEMPLO",
            type: "credit",
            amountCentavos: 9000,
          }),
          seedTransaction({
            providerTransactionId: "refund",
            date: "2026-09-06",
            description: "ESTORNO LOJA EXEMPLO DOIS",
            type: "credit",
            amountCentavos: 8000,
          }),
        ],
      });

      const props = await getGuidedCategorizationProps(userA.session, NOW);

      expect(props.items.map((item) => [item.suggestion, item.noSuggestionReason])).toEqual([
        [null, t.guided.suggestion.cardCredit],
        [null, t.guided.suggestion.refund],
      ]);
      expect(props.aiPendingCount).toBe(2);
    });
  });

  it("flags what the household left for later, and only for that household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "later",
            date: "2026-09-05",
            description: "PIX ENVIADO FULANO",
            type: "debit",
            amountCentavos: -100000,
          }),
          seedTransaction({
            providerTransactionId: "now",
            date: "2026-09-06",
            description: "MERCADO BOM PRECO",
            type: "debit",
            amountCentavos: -5000,
          }),
        ],
      });

      expect(
        await deferCategorization(await transactionIdFor(db, "later"), userB.session, db),
      ).toEqual({ status: "not_found" });
      expect(
        (await getGuidedCategorizationProps(userA.session, NOW)).items.map((item) => item.deferred),
      ).toEqual([false, false]);

      expect(
        await deferCategorization(await transactionIdFor(db, "later"), userA.session, db),
      ).toEqual({ status: "ok" });
      const props = await getGuidedCategorizationProps(userA.session, NOW);
      expect(
        props.items.map((item) => ({ description: item.description, deferred: item.deferred })),
      ).toEqual([
        { description: "PIX ENVIADO FULANO", deferred: true },
        { description: "MERCADO BOM PRECO", deferred: false },
      ]);
      expect(await countUncategorizedTransactions(userA.session, NOW)).toBe(2);
    });
  });

  it("drops every transaction a rule saved from the wizard catches", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: ["1", "2", "3"].map((suffix) =>
          seedTransaction({
            providerTransactionId: `shop-${suffix}`,
            date: `2026-09-1${suffix}`,
            description: `BAZAR DA ESQUINA ${suffix}`,
            type: "debit",
            amountCentavos: -2000,
          }),
        ),
      });

      const before = await getGuidedCategorizationProps(userA.session, NOW);
      expect(before.items.map((item) => item.similarCount)).toEqual([2, 2, 2]);

      await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "shop-1"),
          subcategory: { type: "product", id: "shopping.other" },
          createRule: "on",
          pattern: before.items[0]?.pattern ?? "",
          direction: "debit",
        },
        userA.session,
        db,
      );

      const after = await getGuidedCategorizationProps(userA.session, NOW);
      expect(after.items).toEqual([]);
      await expect(countUncategorizedTransactions(userA.session, NOW)).resolves.toBe(0);
    });
  });

  it("never shows one household's uncategorized transactions to another", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-open",
            date: "2026-09-05",
            description: "PIX RECEBIDO CLIENTE",
            type: "credit",
            amountCentavos: 120000,
          }),
        ],
      });

      const propsB = await getGuidedCategorizationProps(userB.session, NOW);
      expect(propsB.items).toEqual([]);
      expect(propsB.hasAccounts).toBe(false);
      await expect(countUncategorizedTransactions(userB.session, NOW)).resolves.toBe(0);

      await expect(countUncategorizedTransactions(userA.session, NOW)).resolves.toBe(1);
      const access = await listFinancialDataAccessForExport(userA.session);
      expect(access.some((row) => row.kind === "transactions")).toBe(false);
    });
  });

  it("drops a confirmed offset link's two legs from the queue and the count, and brings them back on undo", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "link-debit",
            date: "2026-09-10",
            description: "PIX ENVIADO FULANO",
            type: "debit",
            amountCentavos: -70000,
          }),
          seedTransaction({
            providerTransactionId: "link-credit",
            date: "2026-09-10",
            description: "PIX RECEBIDO CICLANO",
            type: "credit",
            amountCentavos: 70000,
          }),
        ],
      });
      const debitTransactionId = await transactionIdFor(db, "link-debit");
      const creditTransactionId = await transactionIdFor(db, "link-credit");

      const before = await getGuidedCategorizationProps(userA.session, NOW);
      expect(before.items.map((item) => item.description).sort()).toEqual(
        ["PIX ENVIADO FULANO", "PIX RECEBIDO CICLANO"].sort(),
      );
      expect(await countUncategorizedTransactions(userA.session, NOW)).toBe(2);

      expect(
        await confirmLink(
          { debitTransactionId, creditTransactionId, kind: "offset" },
          userA.session,
          db,
          NOW,
        ),
      ).toEqual({ status: "ok" });

      const afterConfirm = await getGuidedCategorizationProps(userA.session, NOW);
      expect(afterConfirm.items).toEqual([]);
      await expect(countUncategorizedTransactions(userA.session, NOW)).resolves.toBe(0);

      expect(await undoLink(debitTransactionId, userA.session, db)).toEqual({ status: "ok" });

      const afterUndo = await getGuidedCategorizationProps(userA.session, NOW);
      expect(afterUndo.items.map((item) => item.description).sort()).toEqual(
        ["PIX ENVIADO FULANO", "PIX RECEBIDO CICLANO"].sort(),
      );
      expect(await countUncategorizedTransactions(userA.session, NOW)).toBe(2);
    });
  });

  it("pre-fills an item with no history from a stored AI suggestion (ADR-0014)", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "ai-no-history",
            date: "2026-09-05",
            description: "PIX ENVIADO MARIA",
            type: "debit",
            amountCentavos: -5000,
          }),
        ],
      });
      const transactionId = await transactionIdFor(db, "ai-no-history");
      const aiSuggestions = new Map<string, SubcategoryRef | null>([
        [transactionId, { type: "product", id: "shopping.other" }],
      ]);

      const props = await getGuidedCategorizationProps(userA.session, NOW, { aiSuggestions });

      expect(props.items).toHaveLength(1);
      expect(props.items[0]?.suggestion).toEqual({
        value: "product:shopping.other",
        label: "Compras · Outras compras",
        reason: t.guided.suggestion.ai,
        source: "ai",
      });
    });
  });

  it("ignores a stored AI suggestion once the household's own history can place the transaction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "bakery-history",
            date: "2026-08-02",
            description: "EMPORIO DO ZE 0208",
            type: "debit",
            amountCentavos: -1500,
          }),
          seedTransaction({
            providerTransactionId: "bakery-pending",
            date: "2026-09-02",
            description: "EMPORIO DO ZE 0209",
            type: "debit",
            amountCentavos: -1800,
          }),
        ],
      });
      await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "bakery-history"),
          subcategory: { type: "product", id: "food.groceries" },
          createRule: "off",
        },
        userA.session,
        db,
      );
      const pendingId = await transactionIdFor(db, "bakery-pending");
      const aiSuggestions = new Map<string, SubcategoryRef | null>([
        [pendingId, { type: "product", id: "shopping.other" }],
      ]);

      const props = await getGuidedCategorizationProps(userA.session, NOW, { aiSuggestions });

      const pendingItem = props.items.find((item) => item.id === pendingId);
      expect(pendingItem?.suggestion?.source).toBe("history");
      expect(pendingItem?.suggestion?.value).toBe("product:food.groceries");
    });
  });

  it("lets a same-fingerprint sibling inherit a stored AI suggestion it was not asked for itself", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "ai-asked",
            date: "2026-09-10",
            description: "PIX ENVIADO CARLOS",
            type: "debit",
            amountCentavos: -3300,
          }),
          seedTransaction({
            providerTransactionId: "ai-sibling",
            date: "2026-09-12",
            description: "PIX ENVIADO CARLOS",
            type: "debit",
            amountCentavos: -3300,
          }),
        ],
      });
      const askedId = await transactionIdFor(db, "ai-asked");
      const aiSuggestions = new Map<string, SubcategoryRef | null>([
        [askedId, { type: "product", id: "shopping.other" }],
      ]);

      const props = await getGuidedCategorizationProps(userA.session, NOW, { aiSuggestions });

      expect(props.items).toHaveLength(2);
      for (const item of props.items) {
        expect(item.suggestion).toEqual({
          value: "product:shopping.other",
          label: "Compras · Outras compras",
          reason: t.guided.suggestion.ai,
          source: "ai",
        });
      }
    });
  });
});
