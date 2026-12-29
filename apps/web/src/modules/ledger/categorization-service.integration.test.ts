import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { householdScope } from "@/modules/households";
import { bankTransaction } from "@/modules/sync/schema";
import { seedSyncedConnection, seedTransaction } from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers, type SeededUser } from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";

import {
  addSubcategory,
  categorizeTransaction,
  changeSubcategoryKind,
  markInternalTransfer,
  removeRule,
  resetTransactionCategory,
} from "./categorization-service";
import { createCategorizationRepository } from "./categorization-repository";
import { readHouseholdLedger } from "./ledger-read";
import {
  internalTransferMark,
  transactionCategorization,
  transactionLink,
  type transactionLinkKindEnum,
} from "./schema";
import { transactionIdFor } from "./test/transaction-id-for";

const UNKNOWN_ID = "00000000-0000-0000-0000-000000000000";
const SEPTEMBER = { from: "2026-09-01", to: "2026-09-30" };

describe("categorizeTransaction (integration)", () => {
  it("sets the manual choice and saves the rule together when createRule is on", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({ providerTransactionId: "a-1", description: "PIX ENVIADO CONDOMINIO" }),
        ],
      });
      const transactionId = await transactionIdFor(db, "a-1");

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "product", id: "housing.condo" },
          createRule: "on",
          pattern: "CONDOMINIO",
          direction: "debit",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      const repository = createCategorizationRepository(householdScope(userA.session));
      const rules = await repository.listRules(db);
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        pattern: "CONDOMINIO",
        direction: "debit",
        amount: null,
        subcategory: { type: "product", id: "housing.condo" },
      });
    });
  });

  it("binds the rule to the transaction's own absolute amount when only this amount is asked for", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-rent-1",
            date: "2026-09-05",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -150000,
          }),
          seedTransaction({
            providerTransactionId: "a-rent-2",
            date: "2026-09-06",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -150000,
          }),
          seedTransaction({
            providerTransactionId: "a-dollars",
            date: "2026-09-08",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -150000,
            currency: "USD",
          }),
          seedTransaction({
            providerTransactionId: "a-other",
            date: "2026-09-07",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -4200,
          }),
        ],
      });
      await seedSyncedConnection(db, userB, {
        household: householdScope(userB.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "b-same",
            date: "2026-09-05",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -150000,
          }),
        ],
      });

      const outcome = await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "a-rent-1"),
          subcategory: { type: "product", id: "housing.rent" },
          createRule: "on",
          pattern: "JOAO SILVA",
          direction: "debit",
          onlyThisAmount: "on",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      const rules = await createCategorizationRepository(householdScope(userA.session)).listRules(
        db,
      );
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        pattern: "JOAO SILVA",
        direction: "debit",
        amount: { amountCentavos: 150000, currency: "BRL" },
        subcategory: { type: "product", id: "housing.rent" },
      });

      const sourceOf = async (session: typeof userA.session, providerTransactionId: string) => {
        const transactionId = await transactionIdFor(db, providerTransactionId);
        const { rows } = await readHouseholdLedger(db, householdScope(session), SEPTEMBER, null, {
          timeZone: "America/Sao_Paulo",
          analysisStart: null,
        });
        const row = rows.find((candidate) => candidate.id === transactionId);
        return row ? (row.categorization?.source ?? "uncategorized") : "not visible";
      };
      expect(await sourceOf(userA.session, "a-rent-1")).toBe("manual");
      expect(await sourceOf(userA.session, "a-rent-2")).toBe("rule");
      expect(await sourceOf(userA.session, "a-other")).toBe("uncategorized");
      expect(await sourceOf(userA.session, "a-dollars")).toBe("uncategorized");
      expect(await sourceOf(userB.session, "b-same")).toBe("uncategorized");
      expect(await sourceOf(userB.session, "a-rent-2")).toBe("not visible");
      expect(
        await createCategorizationRepository(householdScope(userB.session)).listRules(db),
      ).toEqual([]);
    });
  });

  it("saves an any-amount rule when only this amount is off or absent", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-any", amountCentavos: -777 })],
      });

      const outcome = await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "a-any"),
          subcategory: { type: "product", id: "housing.condo" },
          createRule: "on",
          pattern: "COMPRA",
          direction: "debit",
          onlyThisAmount: "off",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      const rules = await createCategorizationRepository(householdScope(userA.session)).listRules(
        db,
      );
      expect(rules.map((rule) => rule.amount)).toEqual([null]);
    });
  });

  it("binds the rule to the transaction's own currency", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-usd",
            description: "AMAZON US",
            amountCentavos: -9900,
            currency: "USD",
          }),
        ],
      });

      const outcome = await categorizeTransaction(
        {
          transactionId: await transactionIdFor(db, "a-usd"),
          subcategory: { type: "product", id: "shopping.other" },
          createRule: "on",
          pattern: "AMAZON US",
          direction: "debit",
          onlyThisAmount: "on",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      const rules = await createCategorizationRepository(householdScope(userA.session)).listRules(
        db,
      );
      expect(rules.map((rule) => rule.amount)).toEqual([{ amountCentavos: 9900, currency: "USD" }]);
    });
  });

  it("saves the category and no rule when only this amount is asked for a transaction of zero", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-zero",
            date: "2026-09-05",
            description: "AJUSTE SEM VALOR",
            amountCentavos: 0,
          }),
        ],
      });
      const transactionId = await transactionIdFor(db, "a-zero");

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "product", id: "housing.condo" },
          createRule: "on",
          pattern: "AJUSTE SEM VALOR",
          direction: "debit",
          onlyThisAmount: "on",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      expect(
        await createCategorizationRepository(householdScope(userA.session)).listRules(db),
      ).toEqual([]);
      const { rows } = await readHouseholdLedger(
        db,
        householdScope(userA.session),
        SEPTEMBER,
        null,
        { timeZone: "America/Sao_Paulo", analysisStart: null },
      );
      expect(rows.find((row) => row.id === transactionId)?.categorization).toMatchObject({
        source: "manual",
        subcategory: { type: "product", id: "housing.condo" },
      });
    });
  });

  it("lets an amount-bound rule coexist with an any-amount rule already on the same pattern and direction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-clash",
            date: "2026-09-05",
            description: "LOJA SEM REGRA",
            amountCentavos: -150000,
          }),
        ],
      });
      const transactionId = await transactionIdFor(db, "a-clash");
      const repository = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repository.saveRule(
          db,
          {
            pattern: "JOAO SILVA",
            direction: "debit",
            amount: null,
            subcategory: { type: "product", id: "food.groceries" },
          },
          userA.id,
        ),
      ).toBe("ok");

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "product", id: "housing.rent" },
          createRule: "on",
          pattern: "JOAO SILVA",
          direction: "debit",
          onlyThisAmount: "on",
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      expect(await repository.listRules(db)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            amount: null,
            subcategory: { type: "product", id: "food.groceries" },
          }),
          expect.objectContaining({
            amount: { amountCentavos: 150000, currency: "BRL" },
            subcategory: { type: "product", id: "housing.rent" },
          }),
        ]),
      );
      const { rows } = await readHouseholdLedger(
        db,
        householdScope(userA.session),
        SEPTEMBER,
        null,
        { timeZone: "America/Sao_Paulo", analysisStart: null },
      );
      expect(rows.find((row) => row.id === transactionId)?.categorization).toMatchObject({
        source: "manual",
        subcategory: { type: "product", id: "housing.rent" },
      });
    });
  });

  it("does not write a rule, amount-bound or not, for another household's transaction", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-foreign",
            date: "2026-09-05",
            description: "PIX ENVIADO JOAO SILVA",
            amountCentavos: -150000,
          }),
        ],
      });
      const transactionId = await transactionIdFor(db, "a-foreign");

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "product", id: "housing.rent" },
          createRule: "on",
          pattern: "JOAO SILVA",
          direction: "debit",
          onlyThisAmount: "on",
        },
        userB.session,
        db,
      );
      expect(outcome).toEqual({ status: "not_found" });

      const repositoryA = createCategorizationRepository(householdScope(userA.session));
      const repositoryB = createCategorizationRepository(householdScope(userB.session));
      expect(await repositoryA.listRules(db)).toEqual([]);
      expect(await repositoryB.listRules(db)).toEqual([]);
      const { rows } = await readHouseholdLedger(
        db,
        householdScope(userA.session),
        SEPTEMBER,
        null,
        { timeZone: "America/Sao_Paulo", analysisStart: null },
      );
      expect(rows.find((row) => row.id === transactionId)?.categorization).toBeNull();
    });
  });

  it("does not write anything for another household's transaction", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-2" })],
      });
      const transactionId = await transactionIdFor(db, "a-2");

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "product", id: "housing.condo" },
          createRule: "off",
        },
        userB.session,
        db,
      );
      expect(outcome).toEqual({ status: "not_found" });

      const repositoryA = createCategorizationRepository(householdScope(userA.session));
      const repositoryB = createCategorizationRepository(householdScope(userB.session));
      expect(await repositoryA.listRules(db)).toEqual([]);
      expect(await repositoryB.listRules(db)).toEqual([]);
    });
  });

  it("returns not_found and writes nothing when the rule's target subcategory belongs to another household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-3" })],
      });
      const transactionId = await transactionIdFor(db, "a-3");
      const repositoryB = createCategorizationRepository(householdScope(userB.session));
      const created = await repositoryB.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (created.status !== "ok") {
        throw new Error("setup failed");
      }

      const outcome = await categorizeTransaction(
        {
          transactionId,
          subcategory: { type: "household", id: created.id },
          createRule: "on",
          pattern: "PRESENTE",
          direction: null,
        },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "not_found" });

      const repositoryA = createCategorizationRepository(householdScope(userA.session));
      expect(await repositoryA.listRules(db)).toEqual([]);
      const rows = await db
        .select()
        .from(bankTransaction)
        .where(eq(bankTransaction.id, transactionId));
      expect(rows).toHaveLength(1);
    });
  });
});

describe("resetTransactionCategory (integration)", () => {
  it("clears a manual choice set through categorizeTransaction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-4" })],
      });
      const transactionId = await transactionIdFor(db, "a-4");
      await categorizeTransaction(
        { transactionId, subcategory: { type: "product", id: "housing.condo" }, createRule: "off" },
        userA.session,
        db,
      );

      expect(await resetTransactionCategory(transactionId, userA.session, db)).toEqual({
        status: "ok",
      });
      expect(await resetTransactionCategory(transactionId, userA.session, db)).toEqual({
        status: "not_found",
      });
    });
  });
});

describe("addSubcategory (integration)", () => {
  it("reports duplicate for a case-insensitive repeat within the same category", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const input = {
        categoryId: "shopping" as const,
        name: "Presentes",
        kind: "variable" as const,
      };
      expect(await addSubcategory(input, userA.session, db)).toEqual({ status: "ok" });
      expect(await addSubcategory({ ...input, name: "presentes" }, userA.session, db)).toEqual({
        status: "duplicate",
      });
    });
  });
});

describe("changeSubcategoryKind (integration)", () => {
  it("overrides a product subcategory's kind for the household", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const outcome = await changeSubcategoryKind(
        { subcategory: { type: "product", id: "leisure.travel" }, kind: "fixed" },
        userA.session,
        db,
      );
      expect(outcome).toEqual({ status: "ok" });

      const repository = createCategorizationRepository(householdScope(userA.session));
      expect(await repository.listKindOverrides(db)).toEqual(
        new Map([["leisure.travel", "fixed"]]),
      );
    });
  });
});

describe("removeRule (integration)", () => {
  it("returns not_found for another household's rule and leaves it in place", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repositoryA = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repositoryA.saveRule(
          db,
          {
            pattern: "CONDOMINIO",
            direction: "debit",
            amount: null,
            subcategory: { type: "product", id: "housing.condo" },
          },
          userA.id,
        ),
      ).toBe("ok");
      const [rule] = await repositoryA.listRules(db);
      if (!rule) {
        throw new Error("setup failed");
      }

      expect(await removeRule(rule.id, userB.session, db)).toEqual({ status: "not_found" });
      expect(await repositoryA.listRules(db)).toHaveLength(1);

      expect(await removeRule(UNKNOWN_ID, userA.session, db)).toEqual({ status: "not_found" });
    });
  });
});

describe("categorizeTransaction on a linked transaction (integration)", () => {
  async function seedLinkedPair(
    db: Database,
    owner: SeededUser,
    kind: (typeof transactionLinkKindEnum.enumValues)[number],
  ) {
    await seedSyncedConnection(db, owner, {
      household: householdScope(owner.session),
      transactions: [
        seedTransaction({
          providerTransactionId: "linked-debit",
          description: "PIX ENVIADO PESSOA EXEMPLO",
          type: "debit",
          amountCentavos: -20000,
        }),
        seedTransaction({
          providerTransactionId: "linked-credit",
          description: "PIX RECEBIDO PESSOA EXEMPLO",
          type: "credit",
          amountCentavos: 20000,
        }),
      ],
    });
    const debitTransactionId = await transactionIdFor(db, "linked-debit");
    const creditTransactionId = await transactionIdFor(db, "linked-credit");
    await db.insert(transactionLink).values({ debitTransactionId, creditTransactionId, kind });
    return { debitTransactionId, creditTransactionId };
  }

  function input(transactionId: string) {
    return {
      transactionId,
      subcategory: { type: "product", id: "housing.condo" },
      createRule: "on",
      pattern: "PESSOA EXEMPLO",
      direction: "debit",
    } as const;
  }

  it("refuses either leg of an offset link and writes no choice, rule or cleared mark", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const { debitTransactionId, creditTransactionId } = await seedLinkedPair(db, userA, "offset");
      await markInternalTransfer(debitTransactionId, false, userA.session, db);

      for (const transactionId of [debitTransactionId, creditTransactionId]) {
        expect(await categorizeTransaction(input(transactionId), userA.session, db)).toEqual({
          status: "linked",
        });
      }

      expect(await db.select().from(transactionCategorization)).toEqual([]);
      expect(await db.select().from(internalTransferMark)).toHaveLength(1);
      expect(
        await createCategorizationRepository(householdScope(userA.session)).listRules(db),
      ).toEqual([]);
    });
  });

  it("still categorizes a leg of a funding link", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const { debitTransactionId } = await seedLinkedPair(db, userA, "funding");

      expect(await categorizeTransaction(input(debitTransactionId), userA.session, db)).toEqual({
        status: "ok",
      });
    });
  });

  it("categorizes a leg whose offset link is hidden because the other leg was removed", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const { debitTransactionId, creditTransactionId } = await seedLinkedPair(db, userA, "offset");
      await db
        .update(bankTransaction)
        .set({ removedAt: new Date() })
        .where(eq(bankTransaction.id, creditTransactionId));

      expect(await categorizeTransaction(input(debitTransactionId), userA.session, db)).toEqual({
        status: "ok",
      });
    });
  });

  it("does not tell another household that a transaction is linked", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const { debitTransactionId } = await seedLinkedPair(db, userA, "offset");

      expect(await categorizeTransaction(input(debitTransactionId), userB.session, db)).toEqual({
        status: "not_found",
      });
    });
  });
});
