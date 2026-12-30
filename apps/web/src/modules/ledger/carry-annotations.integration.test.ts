import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { householdScope } from "@/modules/households";
import { bankTransaction } from "@/modules/sync/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers, type TwoUsers } from "@/modules/sync/test/with-two-users";

import { carryTransactionAnnotations } from "./carry-annotations";
import {
  categorizationDeferral,
  internalTransferMark,
  transactionCategorization,
  transactionLink,
  transactionLinkDismissal,
} from "./schema";

import type { Database } from "@/platform/db/client";

async function idIn(db: Database, accountId: string, providerId: string): Promise<string> {
  const [row] = await db
    .select({ id: bankTransaction.id })
    .from(bankTransaction)
    .where(
      and(
        eq(bankTransaction.accountId, accountId),
        eq(bankTransaction.providerTransactionId, providerId),
      ),
    );
  return row?.id ?? "";
}

const PROVIDER_IDS = ["old", "new", "other-side", "third", "elsewhere"] as const;

async function seedRows(db: Database, owner: TwoUsers["userA"]) {
  const { accountIdsByProvider } = await seedSyncedConnection(db, owner, {
    household: householdScope(owner.session),
    itemId: crypto.randomUUID(),
    accounts: [seedAccount(), seedAccount({ providerAccountId: "acc-2" })],
    transactions: PROVIDER_IDS.map((id) =>
      seedTransaction({
        providerTransactionId: id,
        providerAccountId: id === "elsewhere" ? "acc-2" : "acc-1",
        type: id === "other-side" ? "credit" : "debit",
      }),
    ),
  });
  const accountId = accountIdsByProvider.get("acc-1") ?? "";
  const otherAccountId = accountIdsByProvider.get("acc-2") ?? "";
  const idOf = (id: string) => idIn(db, accountId, id);
  return {
    old: await idOf("old"),
    next: await idOf("new"),
    otherSide: await idOf("other-side"),
    third: await idOf("third"),
    elsewhere: await idIn(db, otherAccountId, "elsewhere"),
  };
}

type Rows = Awaited<ReturnType<typeof seedRows>>;

async function annotate(db: Database, householdId: string, rows: Rows): Promise<void> {
  await db
    .insert(transactionCategorization)
    .values({ transactionId: rows.old, productSubcategoryId: "housing.rent" });
  await db
    .insert(internalTransferMark)
    .values({ transactionId: rows.old, isInternalTransfer: false });
  await db.insert(categorizationDeferral).values({ householdId, transactionId: rows.old });
  await db
    .insert(transactionLink)
    .values({ debitTransactionId: rows.old, creditTransactionId: rows.otherSide, kind: "offset" });
  await db.insert(transactionLinkDismissal).values({
    householdId,
    debitTransactionId: rows.old,
    creditTransactionId: rows.otherSide,
  });
}

async function annotationsOf(db: Database, transactionId: string) {
  const [categories, marks, deferrals, links, dismissals] = await Promise.all([
    db
      .select()
      .from(transactionCategorization)
      .where(eq(transactionCategorization.transactionId, transactionId)),
    db
      .select()
      .from(internalTransferMark)
      .where(eq(internalTransferMark.transactionId, transactionId)),
    db
      .select()
      .from(categorizationDeferral)
      .where(eq(categorizationDeferral.transactionId, transactionId)),
    db.select().from(transactionLink).where(eq(transactionLink.debitTransactionId, transactionId)),
    db
      .select()
      .from(transactionLinkDismissal)
      .where(eq(transactionLinkDismissal.debitTransactionId, transactionId)),
  ]);
  return {
    category: categories[0]?.productSubcategoryId ?? null,
    marked: marks.length,
    deferred: deferrals.length,
    linked: links.length,
    dismissed: dismissals.length,
  };
}

const NOTHING = { category: null, marked: 0, deferred: 0, linked: 0, dismissed: 0 };
const ALL = { category: "housing.rent", marked: 1, deferred: 1, linked: 1, dismissed: 1 };

describe("carryTransactionAnnotations", () => {
  it("copies the choices and moves the link leg to the replacement", async () => {
    await withTwoUsers(async ({ db, userA, householdA }) => {
      const rows = await seedRows(db, userA);
      await annotate(db, householdA, rows);

      await carryTransactionAnnotations(db, userA.scope, [
        { removedId: rows.old, replacementId: rows.next },
      ]);

      expect(await annotationsOf(db, rows.next)).toEqual(ALL);
      expect(await annotationsOf(db, rows.old)).toEqual({ ...ALL, linked: 0 });
    });
  });

  it("keeps a choice and a link the replacement already has", async () => {
    await withTwoUsers(async ({ db, userA, householdA }) => {
      const rows = await seedRows(db, userA);
      await annotate(db, householdA, rows);
      await db
        .insert(transactionCategorization)
        .values({ transactionId: rows.next, productSubcategoryId: "leisure.travel" });
      await db.insert(transactionLink).values({
        debitTransactionId: rows.third,
        creditTransactionId: rows.next,
        kind: "funding",
      });

      await carryTransactionAnnotations(db, userA.scope, [
        { removedId: rows.old, replacementId: rows.next },
      ]);

      expect(await annotationsOf(db, rows.next)).toMatchObject({
        category: "leisure.travel",
        linked: 0,
      });
      expect((await annotationsOf(db, rows.old)).linked).toBe(1);
    });
  });

  describe("a link whose replaced pair was dismissed", () => {
    const linkedPair = async (db: Database) => {
      const [link] = await db.select().from(transactionLink);
      return [link?.debitTransactionId, link?.creditTransactionId];
    };
    const dismiss = (db: Database, householdId: string, debit: string, credit: string) =>
      db
        .insert(transactionLinkDismissal)
        .values({ householdId, debitTransactionId: debit, creditTransactionId: credit });
    const link = (db: Database, debit: string, credit: string) =>
      db
        .insert(transactionLink)
        .values({ debitTransactionId: debit, creditTransactionId: credit, kind: "offset" });

    it("stays on the old rows, whichever leg was replaced", async () => {
      await withTwoUsers(async ({ db, userA, householdA }) => {
        const rows = await seedRows(db, userA);
        await link(db, rows.old, rows.otherSide);
        await dismiss(db, householdA, rows.next, rows.otherSide);

        await carryTransactionAnnotations(db, userA.scope, [
          { removedId: rows.old, replacementId: rows.next },
        ]);
        expect(await linkedPair(db)).toEqual([rows.old, rows.otherSide]);

        await db.delete(transactionLink);
        await link(db, rows.otherSide, rows.old);
        await dismiss(db, householdA, rows.otherSide, rows.next);
        await carryTransactionAnnotations(db, userA.scope, [
          { removedId: rows.old, replacementId: rows.next },
        ]);
        expect(await linkedPair(db)).toEqual([rows.otherSide, rows.old]);
      });
    });

    it("moves neither leg when both are replaced at once", async () => {
      await withTwoUsers(async ({ db, userA, householdA }) => {
        const rows = await seedRows(db, userA);
        await link(db, rows.old, rows.otherSide);
        await dismiss(db, householdA, rows.next, rows.third);

        await carryTransactionAnnotations(db, userA.scope, [
          { removedId: rows.old, replacementId: rows.next },
          { removedId: rows.otherSide, replacementId: rows.third },
        ]);

        expect(await linkedPair(db)).toEqual([rows.old, rows.otherSide]);
      });
    });

    it("still moves when only another household dismissed it", async () => {
      await withTwoUsers(async ({ db, userA, householdB }) => {
        const rows = await seedRows(db, userA);
        await link(db, rows.old, rows.otherSide);
        await dismiss(db, householdB, rows.next, rows.otherSide);

        await carryTransactionAnnotations(db, userA.scope, [
          { removedId: rows.old, replacementId: rows.next },
        ]);

        expect(await linkedPair(db)).toEqual([rows.next, rows.otherSide]);
      });
    });
  });

  it("carries nothing for another user's transactions, or across accounts", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      const rows = await seedRows(db, userA);
      const theirs = await seedRows(db, userB);
      await annotate(db, householdA, rows);

      await carryTransactionAnnotations(db, userB.scope, [
        { removedId: rows.old, replacementId: rows.next },
        { removedId: rows.old, replacementId: theirs.next },
      ]);
      await carryTransactionAnnotations(db, userA.scope, [
        { removedId: rows.old, replacementId: theirs.third },
        { removedId: rows.old, replacementId: rows.elsewhere },
      ]);

      for (const id of [rows.next, rows.elsewhere, theirs.next, theirs.third]) {
        expect(await annotationsOf(db, id)).toEqual(NOTHING);
      }
      expect(await annotationsOf(db, rows.old)).toEqual(ALL);
    });
  });
});
