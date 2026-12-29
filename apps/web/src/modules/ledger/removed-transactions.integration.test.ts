import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { householdScope } from "@/modules/households";
import { bankTransaction } from "@/modules/sync/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers, type TwoUsers } from "@/modules/sync/test/with-two-users";

import { createCategorizationRepository } from "./categorization-repository";
import { createHouseholdLedgerRepository } from "./repository";
import { transactionIdFor } from "./test/transaction-id-for";
import { createTransactionLinkRepository } from "./transaction-link-repository";

import type { Database } from "@/platform/db/client";

const REMOVED_AT = new Date("2026-09-22T06:00:00.000Z");
const SEPTEMBER = { days: { from: "2026-09-01", to: "2026-09-30" }, accountId: null };

async function seed(db: Database, owner: TwoUsers["userA"]) {
  const debit = (providerTransactionId: string) =>
    seedTransaction({ providerTransactionId, type: "debit", amountCentavos: -5000 });
  await seedSyncedConnection(db, owner, {
    household: householdScope(owner.session),
    accounts: [seedAccount()],
    transactions: [
      debit("debit-1"),
      debit("debit-2"),
      seedTransaction({ providerTransactionId: "credit-1", type: "credit", amountCentavos: 5000 }),
    ],
  });
  return {
    debit: await transactionIdFor(db, "debit-1"),
    otherDebit: await transactionIdFor(db, "debit-2"),
    credit: await transactionIdFor(db, "credit-1"),
  };
}

async function setRemoved(db: Database, id: string, removedAt: Date | null): Promise<void> {
  await db.update(bankTransaction).set({ removedAt }).where(eq(bankTransaction.id, id));
}

describe("a transaction the provider removed", () => {
  it("is absent from the household ledger", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = await seed(db, userA);
      await setRemoved(db, ids.debit, REMOVED_AT);

      const listed = await createHouseholdLedgerRepository(
        householdScope(userA.session),
      ).listTransactionsInRange(db, SEPTEMBER);

      expect(listed.map((row) => row.id).sort()).toEqual([ids.otherDebit, ids.credit].sort());
    });
  });

  it("cannot be categorized, marked or deferred, and leaves the deferred list", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = await seed(db, userA);
      const repository = createCategorizationRepository(householdScope(userA.session));
      await repository.defer(db, ids.debit);
      await setRemoved(db, ids.debit, REMOVED_AT);

      expect(await repository.listDeferredTransactionIds(db)).toEqual(new Set());
      expect(
        await repository.setManual(
          db,
          ids.debit,
          { type: "product", id: "food.groceries" },
          userA.id,
        ),
      ).toBe("not_found");
      expect(await repository.setTransferMark(db, ids.debit, true, userA.id)).toBe("not_found");
      expect(await repository.defer(db, ids.debit)).toBe("not_found");
      expect(await repository.absoluteAmountOf(db, ids.debit)).toBeNull();

      await setRemoved(db, ids.debit, null);
      expect(await repository.listDeferredTransactionIds(db)).toEqual(new Set([ids.debit]));
    });
  });

  it("hides its confirmed link until it returns", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = await seed(db, userA);
      const links = createTransactionLinkRepository(householdScope(userA.session));
      const pair = { debitTransactionId: ids.debit, creditTransactionId: ids.credit };
      await links.confirm(db, { ...pair, kind: "offset" }, userA.id);

      for (const leg of [ids.debit, ids.credit]) {
        await setRemoved(db, leg, REMOVED_AT);
        expect(await links.listConfirmedLinks(db)).toEqual([]);
        await setRemoved(db, leg, null);
        expect(await links.listConfirmedLinks(db)).toEqual([{ ...pair, kind: "offset" }]);
      }
    });
  });

  it("cannot be confirmed or dismissed as a link leg", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = await seed(db, userA);
      const links = createTransactionLinkRepository(householdScope(userA.session));

      for (const leg of [ids.debit, ids.credit]) {
        await setRemoved(db, leg, REMOVED_AT);
        expect(
          await links.confirm(
            db,
            { debitTransactionId: ids.debit, creditTransactionId: ids.credit, kind: "offset" },
            userA.id,
          ),
        ).toBe("not_found");
        expect(await links.dismiss(db, ids.debit, ids.credit)).toBe("not_found");
        await setRemoved(db, leg, null);
      }
      expect(await links.listDismissals(db)).toEqual([]);
    });
  });

  it("gives up its hidden link when the surviving leg is linked again", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = await seed(db, userA);
      const links = createTransactionLinkRepository(householdScope(userA.session));
      await links.confirm(
        db,
        { debitTransactionId: ids.debit, creditTransactionId: ids.credit, kind: "offset" },
        userA.id,
      );
      await setRemoved(db, ids.debit, REMOVED_AT);

      const replacement = {
        debitTransactionId: ids.otherDebit,
        creditTransactionId: ids.credit,
        kind: "offset" as const,
      };
      const refused = { ...replacement, creditTransactionId: ids.debit };
      expect(await links.confirm(db, refused, userA.id)).toBe("not_found");
      await setRemoved(db, ids.debit, null);
      expect(await links.listConfirmedLinks(db)).toHaveLength(1);
      await setRemoved(db, ids.debit, REMOVED_AT);
      expect(await links.confirm(db, replacement, userA.id)).toBe("ok");
      await setRemoved(db, ids.debit, null);
      expect(await links.listConfirmedLinks(db)).toEqual([replacement]);
    });
  });

  it("keeps its hidden link when another household names the surviving leg", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const ids = await seed(db, userA);
      const linksA = createTransactionLinkRepository(householdScope(userA.session));
      const linksB = createTransactionLinkRepository(householdScope(userB.session));
      const pair = { debitTransactionId: ids.debit, creditTransactionId: ids.credit };
      await linksA.confirm(db, { ...pair, kind: "offset" }, userA.id);
      await setRemoved(db, ids.debit, REMOVED_AT);

      expect(
        await linksB.confirm(
          db,
          { debitTransactionId: ids.otherDebit, creditTransactionId: ids.credit, kind: "offset" },
          userB.id,
        ),
      ).toBe("not_found");

      await setRemoved(db, ids.debit, null);
      expect(await linksA.listConfirmedLinks(db)).toEqual([{ ...pair, kind: "offset" }]);
    });
  });

  it("keeps its hidden link when another household confirms a pair of its own", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const ids = await seed(db, userA);
      await seedSyncedConnection(db, userB, {
        household: householdScope(userB.session),
        itemId: "item-b",
        accounts: [seedAccount()],
        transactions: [
          seedTransaction({ providerTransactionId: "b-debit", amountCentavos: -100 }),
          seedTransaction({
            providerTransactionId: "b-credit",
            type: "credit",
            amountCentavos: 100,
          }),
        ],
      });
      const linksA = createTransactionLinkRepository(householdScope(userA.session));
      const linksB = createTransactionLinkRepository(householdScope(userB.session));
      const pair = { debitTransactionId: ids.debit, creditTransactionId: ids.credit };
      await linksA.confirm(db, { ...pair, kind: "offset" }, userA.id);
      await setRemoved(db, ids.debit, REMOVED_AT);

      expect(
        await linksB.confirm(
          db,
          {
            debitTransactionId: await transactionIdFor(db, "b-debit"),
            creditTransactionId: await transactionIdFor(db, "b-credit"),
            kind: "offset",
          },
          userB.id,
        ),
      ).toBe("ok");

      await setRemoved(db, ids.debit, null);
      expect(await linksA.listConfirmedLinks(db)).toEqual([{ ...pair, kind: "offset" }]);
    });
  });
});
