import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { member, organization } from "@/modules/auth/schema";
import { householdScope } from "@/modules/households";
import {
  moveSeededAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";

import { createCategorizationRepository } from "./categorization-repository";
import { createHouseholdLedgerRepository } from "./repository";
import {
  categorizationDeferral,
  categorizationRule,
  fixedSuggestionDismissal,
  transactionCategorization,
} from "./schema";
import { transactionIdFor } from "./test/transaction-id-for";

import type { Database } from "@/platform/db/client";

const SEPTEMBER = { from: "2026-09-01", to: "2026-09-30" };
const UNKNOWN_ID = "00000000-0000-0000-0000-000000000000";

// Runs sideEffect right after the first read through db resolves, before the
// caller's next statement: a deterministic stand-in for another request
// committing between a repository's scope check and its write.
function afterFirstRead(db: Database, sideEffect: () => Promise<unknown>): Database {
  let fired = false;
  const wrap = (builder: object): object =>
    new Proxy(builder, {
      get(target, prop) {
        const value: unknown = Reflect.get(target, prop, target);
        if (typeof value !== "function") {
          return value;
        }
        const method = value as (...args: unknown[]) => unknown;
        if (prop === "then") {
          return (
            onFulfilled?: (rows: unknown) => unknown,
            onRejected?: (error: unknown) => unknown,
          ) =>
            (
              method.call(target, async (rows: unknown) => {
                await sideEffect();
                return rows;
              }) as Promise<unknown>
            ).then(onFulfilled, onRejected);
        }
        return (...args: unknown[]) => {
          const result = method.apply(target, args);
          return result !== null && typeof result === "object" ? wrap(result) : result;
        };
      },
    });
  return new Proxy(db, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== "function") {
        return value;
      }
      const method = value as (...args: unknown[]) => unknown;
      if (prop === "select" && !fired) {
        return (...args: unknown[]) => {
          fired = true;
          return wrap(method.apply(target, args) as object);
        };
      }
      return method.bind(target);
    },
  });
}

describe("categorization repository (integration)", () => {
  it("adds and lists a household's own subcategories, rejecting a case-insensitive duplicate", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      const created = await repoA.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      expect(created.status).toBe("ok");

      expect(
        await repoA.addHouseholdSubcategory(db, {
          categoryId: "shopping",
          name: "presentes",
          kind: "fixed",
        }),
      ).toEqual({ status: "duplicate" });

      expect(
        (
          await repoA.addHouseholdSubcategory(db, {
            categoryId: "leisure",
            name: "Presentes",
            kind: "variable",
          })
        ).status,
      ).toBe("ok");

      expect(await repoA.listHouseholdSubcategories(db)).toHaveLength(2);
      expect(await repoB.listHouseholdSubcategories(db)).toEqual([]);
    });
  });

  it("overrides and resets a product subcategory's kind, scoped to the household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(await repoA.setKind(db, { type: "product", id: "leisure.travel" }, "fixed")).toBe(
        "ok",
      );
      expect(await repoA.listKindOverrides(db)).toEqual(new Map([["leisure.travel", "fixed"]]));
      expect(await repoB.listKindOverrides(db)).toEqual(new Map());

      expect(await repoA.setKind(db, { type: "product", id: "leisure.travel" }, "variable")).toBe(
        "ok",
      );
      expect(await repoA.listKindOverrides(db)).toEqual(new Map());
    });
  });

  it("changes a household subcategory's kind only from its own household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));
      const created = await repoA.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (created.status !== "ok") {
        throw new Error("setup failed");
      }

      expect(await repoA.setKind(db, { type: "household", id: created.id }, "fixed")).toBe("ok");
      expect((await repoA.listHouseholdSubcategories(db))[0]).toMatchObject({ kind: "fixed" });

      expect(await repoB.setKind(db, { type: "household", id: created.id }, "income")).toBe(
        "not_found",
      );
      expect((await repoA.listHouseholdSubcategories(db))[0]).toMatchObject({ kind: "fixed" });

      expect(await repoA.setKind(db, { type: "household", id: UNKNOWN_ID }, "fixed")).toBe(
        "not_found",
      );
    });
  });

  it("saves, upserts and deletes a rule, scoped to the household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(
        await repoA.saveRule(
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
      const rulesA = await repoA.listRules(db);
      expect(rulesA).toHaveLength(1);
      expect(rulesA[0]).toMatchObject({
        pattern: "CONDOMINIO",
        direction: "debit",
        amount: null,
        subcategory: { type: "product", id: "housing.condo" },
      });
      expect(await repoB.listRules(db)).toEqual([]);

      expect(
        await repoA.saveRule(
          db,
          {
            pattern: "CONDOMINIO",
            direction: "debit",
            amount: null,
            subcategory: { type: "product", id: "housing.rent" },
          },
          userA.id,
        ),
      ).toBe("ok");
      const updated = await repoA.listRules(db);
      expect(updated).toHaveLength(1);
      expect(updated[0]?.subcategory).toEqual({ type: "product", id: "housing.rent" });

      const ruleId = updated[0]?.id ?? "";
      expect(await repoB.deleteRule(db, ruleId)).toBe("not_found");
      expect(await repoA.listRules(db)).toHaveLength(1);
      expect(await repoA.deleteRule(db, ruleId)).toBe("ok");
      expect(await repoA.listRules(db)).toEqual([]);
    });
  });

  it("saves, upserts and lists an amount-bound rule with its currency, scoped to the household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));
      const rent = {
        pattern: "PIX JOAO SILVA",
        direction: "debit" as const,
        amount: { amountCentavos: 150000, currency: "BRL" },
      };

      expect(
        await repoA.saveRule(
          db,
          { ...rent, subcategory: { type: "product", id: "food.groceries" } },
          userA.id,
        ),
      ).toBe("ok");
      expect(
        await repoA.saveRule(
          db,
          { ...rent, subcategory: { type: "product", id: "housing.rent" } },
          userA.id,
        ),
      ).toBe("ok");

      const rulesA = await repoA.listRules(db);
      expect(rulesA).toHaveLength(1);
      expect(rulesA[0]).toMatchObject({
        ...rent,
        subcategory: { type: "product", id: "housing.rent" },
      });

      expect(await repoB.listRules(db)).toEqual([]);
      expect(await repoB.deleteRule(db, rulesA[0]?.id ?? "")).toBe("not_found");
      expect(
        await repoB.saveRule(
          db,
          { ...rent, subcategory: { type: "product", id: "food.groceries" } },
          userB.id,
        ),
      ).toBe("ok");
      expect((await repoA.listRules(db))[0]?.subcategory).toEqual({
        type: "product",
        id: "housing.rent",
      });
    });
  });

  it("lets an amount-bound rule and an any-amount rule coexist on the same pattern and direction, and two different amounts coexist", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const save = (amount: { amountCentavos: number; currency: string } | null) =>
        repoA.saveRule(
          db,
          {
            pattern: "PIX JOAO SILVA",
            direction: "debit",
            amount,
            subcategory: { type: "product", id: "housing.rent" },
          },
          userA.id,
        );

      expect(await save(null)).toBe("ok");
      expect(await save({ amountCentavos: 150000, currency: "BRL" })).toBe("ok");
      expect(await save({ amountCentavos: 4200, currency: "BRL" })).toBe("ok");
      expect(await save({ amountCentavos: 150000, currency: "USD" })).toBe("ok");

      const amounts = (await repoA.listRules(db)).map((rule) => rule.amount);
      expect(amounts).toHaveLength(4);
      expect(amounts).toEqual(
        expect.arrayContaining([
          null,
          { amountCentavos: 150000, currency: "BRL" },
          { amountCentavos: 4200, currency: "BRL" },
          { amountCentavos: 150000, currency: "USD" },
        ]),
      );
    });
  });

  it("refuses an amount-bound rule whose amount is not positive or has no currency", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));

      for (const amountCentavos of [0, -150000]) {
        await expect(
          repoA.saveRule(
            db,
            {
              pattern: "PIX JOAO SILVA",
              direction: "debit",
              amount: { amountCentavos, currency: "BRL" },
              subcategory: { type: "product", id: "housing.rent" },
            },
            userA.id,
          ),
        ).rejects.toThrow();
      }
      for (const amount of [
        { amountCentavos: 150000, amountCurrency: null },
        { amountCentavos: null, amountCurrency: "BRL" },
      ]) {
        await expect(
          db.insert(categorizationRule).values({
            householdId: householdScope(userA.session).householdId,
            pattern: "PIX JOAO SILVA",
            direction: "debit",
            productSubcategoryId: "housing.rent",
            ...amount,
          }),
        ).rejects.toThrow();
      }
      expect(await repoA.listRules(db)).toEqual([]);
    });
  });

  it("reads a transaction's absolute amount and currency only through its own household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          seedTransaction({
            providerTransactionId: "a-amount",
            amountCentavos: -150000,
            currency: "USD",
          }),
        ],
      });
      const transactionId = await transactionIdFor(db, "a-amount");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(await repoA.absoluteAmountOf(db, transactionId)).toEqual({
        amountCentavos: 150000,
        currency: "USD",
      });
      expect(await repoB.absoluteAmountOf(db, transactionId)).toBeNull();
      expect(await repoA.absoluteAmountOf(db, UNKNOWN_ID)).toBeNull();
    });
  });

  it("refuses a rule that targets another household's own subcategory", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));
      const created = await repoB.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (created.status !== "ok") {
        throw new Error("setup failed");
      }

      expect(
        await repoA.saveRule(
          db,
          {
            pattern: "PRESENTE",
            direction: null,
            amount: null,
            subcategory: { type: "household", id: created.id },
          },
          userA.id,
        ),
      ).toBe("not_found");
      expect(await repoA.listRules(db)).toEqual([]);
    });
  });

  it("sets, upserts and clears a manual categorization only through the transaction's own household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-1" })],
      });
      const transactionId = await transactionIdFor(db, "a-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(
        await repoB.setManual(
          db,
          transactionId,
          { type: "product", id: "housing.condo" },
          userB.id,
        ),
      ).toBe("not_found");

      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "product", id: "housing.condo" },
          userA.id,
        ),
      ).toBe("ok");
      expect(
        await repoA.setManual(db, transactionId, { type: "product", id: "housing.rent" }, userA.id),
      ).toBe("ok");

      const bSubcategory = await repoB.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (bSubcategory.status !== "ok") {
        throw new Error("setup failed");
      }
      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "household", id: bSubcategory.id },
          userA.id,
        ),
      ).toBe("not_found");

      expect(await repoB.clearManual(db, transactionId)).toBe("not_found");
      expect(await repoA.clearManual(db, transactionId)).toBe("ok");
      expect(await repoA.clearManual(db, transactionId)).toBe("not_found");
    });
  });

  it("refuses to set or clear a manual choice on an unassigned account's transaction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "a-1" })],
      });
      const transactionId = await transactionIdFor(db, "a-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "product", id: "housing.condo" },
          userA.id,
        ),
      ).toBe("ok");

      await db.delete(member).where(eq(member.userId, userA.id));

      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "product", id: "food.groceries" },
          userA.id,
        ),
      ).toBe("not_found");
      expect(await repoA.clearManual(db, transactionId)).toBe("not_found");
    });
  });

  it("does not let an unknown transaction id be categorized", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repoA.setManual(db, UNKNOWN_ID, { type: "product", id: "housing.condo" }, userA.id),
      ).toBe("not_found");
    });
  });

  it("carries a product-subcategory manual choice along when its account moves to another household", async () => {
    await withTwoUsers(async ({ db, userA, householdB }) => {
      const seeded = await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "move-1" })],
      });
      const transactionId = await transactionIdFor(db, "move-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "product", id: "housing.condo" },
          userA.id,
        ),
      ).toBe("ok");

      await joinHousehold(db, userA.id, householdB);
      const accountId = seeded.accountIdsByProvider.get("acc-1") ?? "";
      expect(await moveSeededAccount(db, userA, accountId, householdB)).toBe("ok");

      const ledgerA = createHouseholdLedgerRepository(householdScope(userA.session));
      const rowsA = await ledgerA.listTransactionsInRange(db, {
        days: SEPTEMBER,
        accountId: null,
      });
      expect(rowsA.find((row) => row.id === transactionId)).toBeUndefined();

      const ledgerB = createHouseholdLedgerRepository({ householdId: householdB });
      const rowsB = await ledgerB.listTransactionsInRange(db, {
        days: SEPTEMBER,
        accountId: null,
      });
      expect(rowsB.find((row) => row.id === transactionId)?.manual).toEqual({
        type: "product",
        id: "housing.condo",
      });
    });
  });

  it("stops resolving a manual choice pointing at the origin household's own subcategory once the account moves, and lets the destination take over", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdB }) => {
      const seeded = await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "move-2" })],
      });
      const transactionId = await transactionIdFor(db, "move-2");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const ownSubcategory = await repoA.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (ownSubcategory.status !== "ok") {
        throw new Error("setup failed");
      }
      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "household", id: ownSubcategory.id },
          userA.id,
        ),
      ).toBe("ok");

      await joinHousehold(db, userA.id, householdB);
      const accountId = seeded.accountIdsByProvider.get("acc-1") ?? "";
      expect(await moveSeededAccount(db, userA, accountId, householdB)).toBe("ok");

      const ledgerB = createHouseholdLedgerRepository({ householdId: householdB });
      const rowsB = await ledgerB.listTransactionsInRange(db, {
        days: SEPTEMBER,
        accountId: null,
      });
      expect(rowsB.find((row) => row.id === transactionId)?.manual).toBeNull();

      const repoB = createCategorizationRepository({ householdId: householdB });
      expect(await repoB.listHouseholdSubcategories(db)).toEqual([]);
      expect(
        await repoB.setManual(
          db,
          transactionId,
          { type: "household", id: ownSubcategory.id },
          userB.id,
        ),
      ).toBe("not_found");

      expect(
        await repoB.setManual(db, transactionId, { type: "product", id: "housing.rent" }, userB.id),
      ).toBe("ok");
      const rowsAfterOverwrite = await ledgerB.listTransactionsInRange(db, {
        days: SEPTEMBER,
        accountId: null,
      });
      expect(rowsAfterOverwrite.find((row) => row.id === transactionId)?.manual).toEqual({
        type: "product",
        id: "housing.rent",
      });
      expect(await repoB.clearManual(db, transactionId)).toBe("ok");

      expect(
        await repoA.setManual(
          db,
          transactionId,
          { type: "product", id: "housing.condo" },
          userA.id,
        ),
      ).toBe("not_found");
      expect(await repoA.clearManual(db, transactionId)).toBe("not_found");
    });
  });

  it("sets and clears a transfer mark only through the transaction's own household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "mark-1" })],
      });
      const transactionId = await transactionIdFor(db, "mark-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(await repoB.setTransferMark(db, transactionId, true, userB.id)).toBe("not_found");
      expect(await repoB.clearTransferMark(db, transactionId)).toBe("not_found");

      expect(await repoA.setTransferMark(db, transactionId, true, userA.id)).toBe("ok");
      const rowsA = await createHouseholdLedgerRepository(
        householdScope(userA.session),
      ).listTransactionsInRange(db, { days: SEPTEMBER, accountId: null });
      expect(rowsA.find((row) => row.id === transactionId)?.transferMark).toBe(true);
      const rowsB = await createHouseholdLedgerRepository(
        householdScope(userB.session),
      ).listTransactionsInRange(db, { days: SEPTEMBER, accountId: null });
      expect(rowsB).toEqual([]);

      expect(await repoB.setTransferMark(db, transactionId, false, userB.id)).toBe("not_found");
      expect(await repoB.clearTransferMark(db, transactionId)).toBe("not_found");
      expect(
        (
          await createHouseholdLedgerRepository(
            householdScope(userA.session),
          ).listTransactionsInRange(db, { days: SEPTEMBER, accountId: null })
        ).find((row) => row.id === transactionId)?.transferMark,
      ).toBe(true);

      expect(await repoA.setTransferMark(db, transactionId, false, userA.id)).toBe("ok");
      expect(
        (
          await createHouseholdLedgerRepository(
            householdScope(userA.session),
          ).listTransactionsInRange(db, { days: SEPTEMBER, accountId: null })
        ).find((row) => row.id === transactionId)?.transferMark,
      ).toBe(false);

      expect(await repoA.clearTransferMark(db, transactionId)).toBe("ok");
      expect(await repoA.clearTransferMark(db, transactionId)).toBe("ok");
    });
  });

  it("clears a transfer mark idempotently: ok whether or not a mark exists, not_found only when the transaction is out of scope", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "clear-idempotent" })],
      });
      const transactionId = await transactionIdFor(db, "clear-idempotent");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(await repoA.clearTransferMark(db, transactionId)).toBe("ok");
      expect(await repoB.clearTransferMark(db, transactionId)).toBe("not_found");

      await db.delete(member).where(eq(member.userId, userA.id));
      expect(await repoA.clearTransferMark(db, transactionId)).toBe("not_found");
    });
  });

  it("refuses to set or clear a transfer mark on an unassigned account's transaction", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "mark-unassigned" })],
      });
      const transactionId = await transactionIdFor(db, "mark-unassigned");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(await repoA.setTransferMark(db, transactionId, true, userA.id)).toBe("ok");

      await db.delete(member).where(eq(member.userId, userA.id));

      expect(await repoA.setTransferMark(db, transactionId, false, userA.id)).toBe("not_found");
      expect(await repoA.clearTransferMark(db, transactionId)).toBe("not_found");
    });
  });

  it("refuses a manual choice when the account moves to another household between the scope check and the write (#13)", async () => {
    await withTwoUsers(async ({ db, userA, householdB }) => {
      const seeded = await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "move-race-1" })],
      });
      const transactionId = await transactionIdFor(db, "move-race-1");
      await joinHousehold(db, userA.id, householdB);
      const accountId = seeded.accountIdsByProvider.get("acc-1") ?? "";
      const racingDb = afterFirstRead(db, () =>
        moveSeededAccount(db, userA, accountId, householdB),
      );

      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(
        await repoA.setManual(
          racingDb,
          transactionId,
          { type: "product", id: "housing.condo" },
          userA.id,
        ),
      ).toBe("not_found");

      expect(
        await db
          .select()
          .from(transactionCategorization)
          .where(eq(transactionCategorization.transactionId, transactionId)),
      ).toEqual([]);
    });
  });

  it("carries a transfer mark along when its account moves to another household", async () => {
    await withTwoUsers(async ({ db, userA, householdB }) => {
      const seeded = await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "mark-move-1" })],
      });
      const transactionId = await transactionIdFor(db, "mark-move-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(await repoA.setTransferMark(db, transactionId, true, userA.id)).toBe("ok");

      await joinHousehold(db, userA.id, householdB);
      const accountId = seeded.accountIdsByProvider.get("acc-1") ?? "";
      expect(await moveSeededAccount(db, userA, accountId, householdB)).toBe("ok");

      const ledgerB = createHouseholdLedgerRepository({ householdId: householdB });
      const rowsB = await ledgerB.listTransactionsInRange(db, {
        days: SEPTEMBER,
        accountId: null,
      });
      expect(rowsB.find((row) => row.id === transactionId)?.transferMark).toBe(true);
    });
  });

  it("defers a transaction only through its own household and lists it only there", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "defer-1" })],
      });
      const transactionId = await transactionIdFor(db, "defer-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));

      expect(await repoB.defer(db, transactionId)).toBe("not_found");
      expect(await repoB.defer(db, UNKNOWN_ID)).toBe("not_found");
      expect(await db.select().from(categorizationDeferral)).toEqual([]);

      expect(await repoA.defer(db, transactionId)).toBe("ok");
      expect(await repoA.defer(db, transactionId)).toBe("ok");
      expect(await repoA.listDeferredTransactionIds(db)).toEqual(new Set([transactionId]));
      expect(await repoB.listDeferredTransactionIds(db)).toEqual(new Set());
    });
  });

  it("leaves a deferral behind when its account moves to another household", async () => {
    await withTwoUsers(async ({ db, userA, householdB }) => {
      const seeded = await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [seedTransaction({ providerTransactionId: "defer-move-1" })],
      });
      const transactionId = await transactionIdFor(db, "defer-move-1");
      const repoA = createCategorizationRepository(householdScope(userA.session));
      expect(await repoA.defer(db, transactionId)).toBe("ok");

      await joinHousehold(db, userA.id, householdB);
      const accountId = seeded.accountIdsByProvider.get("acc-1") ?? "";
      expect(await moveSeededAccount(db, userA, accountId, householdB)).toBe("ok");

      expect(await repoA.listDeferredTransactionIds(db)).toEqual(new Set());
      const repoB = createCategorizationRepository({ householdId: householdB });
      expect(await repoB.listDeferredTransactionIds(db)).toEqual(new Set());
      expect(await repoA.defer(db, transactionId)).toBe("not_found");
    });
  });

  it("dismisses a fixed-cost suggestion once per household and target, and only there", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const repoA = createCategorizationRepository(householdScope(userA.session));
      const repoB = createCategorizationRepository(householdScope(userB.session));
      const own = await repoA.addHouseholdSubcategory(db, {
        categoryId: "shopping",
        name: "Presentes",
        kind: "variable",
      });
      if (own.status !== "ok") {
        throw new Error("setup failed");
      }
      const product = { type: "product", id: "food.groceries" } as const;
      const household = { type: "household", id: own.id } as const;

      for (const target of [product, household]) {
        expect(await repoA.dismissFixedSuggestion(db, target)).toBe("ok");
        expect(await repoA.dismissFixedSuggestion(db, target)).toBe("ok");
      }

      expect(await repoA.listFixedSuggestionDismissals(db)).toHaveLength(2);
      expect(await repoA.listFixedSuggestionDismissals(db)).toEqual(
        expect.arrayContaining([product, household]),
      );
      expect(await repoB.listFixedSuggestionDismissals(db)).toEqual([]);

      expect(await repoB.dismissFixedSuggestion(db, household)).toBe("not_found");
      expect(await repoB.listFixedSuggestionDismissals(db)).toEqual([]);
      expect(await repoB.dismissFixedSuggestion(db, product)).toBe("ok");
      expect(await db.select().from(fixedSuggestionDismissal)).toHaveLength(3);
      expect(await repoB.listFixedSuggestionDismissals(db)).toEqual([product]);
      expect(await repoA.listFixedSuggestionDismissals(db)).toHaveLength(2);
    });
  });

  it("drops a household's dismissals with the household", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA, householdB }) => {
      for (const user of [userA, userB]) {
        const repository = createCategorizationRepository(householdScope(user.session));
        await repository.dismissFixedSuggestion(db, { type: "product", id: "food.groceries" });
      }

      await db.delete(organization).where(eq(organization.id, householdA));

      const left = await db.select().from(fixedSuggestionDismissal);
      expect(left.map((row) => row.householdId)).toEqual([householdB]);
    });
  });
});
