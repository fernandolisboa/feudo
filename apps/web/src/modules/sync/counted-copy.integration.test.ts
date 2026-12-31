import { PRODUCT_SUBCATEGORIES } from "@feudo/core";
import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member, organization, user } from "@/modules/auth/schema";
import {
  categorizationDeferral,
  householdSubcategory,
  internalTransferMark,
  transactionCategorization,
  transactionLink,
  transactionLinkDismissal,
} from "@/modules/ledger/schema";
import { reserveMark } from "@/modules/reserve/schema";
import type { Database } from "@/platform/db/client";

import {
  askAgainAboutAccounts,
  countHeldAccount,
  listRepeatedPairs,
  listSeparateAnswers,
  mergeRepeatedAccounts,
  separateAccounts,
} from "./repeated-accounts";
import { STALE_AFTER_MS } from "./freshness";
import { createHouseholdAccountsRepository, createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection, bankTransaction, separateAccountPair } from "./schema";
import { deleteConnection, moveAccount, replaceConnectionItem, syncHouseholdNow } from "./service";
import {
  accountIn,
  add,
  depsOf,
  FIRST,
  inHouseholdOf,
  item,
  OTHER,
  REMADE,
  syncAll,
  type Items,
  type ReadAt,
} from "./test/listed-items";
import { seedAccount, seedSyncedConnection } from "./test/seed-synced-connection";
import { joinHousehold, seedUser, withTwoUsers, type SeededUser } from "./test/with-two-users";
import type { TwoUsers } from "./test/with-two-users";

const NAME = "Conjunta";
const THIRD = item(4);
const SHARED_SINCE = "2026-01-01";
const SUBCATEGORY = PRODUCT_SUBCATEGORIES[0].id;

const quiet = { name: NAME, rows: 1, balance: 500_000 };
const busy = { ...quiet, rows: 4 };
const other = { name: "Outra", rows: 4, amounts: 900, balance: 7 };

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

type Couple = TwoUsers & { ana: SeededUser; bia: SeededUser; caio: SeededUser; household: string };

async function withCouple(run: (couple: Couple) => Promise<void>): Promise<void> {
  await withTwoUsers(async (users) => {
    await joinHousehold(users.db, users.userB.id, users.householdA);
    await run({
      ...users,
      ana: users.userA,
      bia: inHouseholdOf(users.userB, users.householdA),
      caio: await seedUser(users.db, "Caio", users.householdA, "member"),
      household: users.householdA,
    });
  });
}

async function connect(
  db: Database,
  items: Items,
  person: SeededUser,
  itemId: string,
  readAt?: ReadAt,
) {
  const outcome = await add(db, items, person, itemId, { confirmation: "leaveOut", readAt });
  if (outcome.status !== "ok") {
    throw new Error(`expected a connection, got ${outcome.status}`);
  }
  return outcome;
}

const idOf = async (db: Database, itemId: string, name = NAME) =>
  (await accountIn(db, itemId, name)).id;

async function rowIds(db: Database, accountId: string): Promise<string[]> {
  const rows = await db
    .select({ id: bankTransaction.id })
    .from(bankTransaction)
    .where(eq(bankTransaction.accountId, accountId))
    .orderBy(asc(bankTransaction.date));
  return rows.map((row) => row.id);
}

// Everything a household can choose about an account, on one copy of it.
async function choose(db: Database, person: SeededUser, household: string, itemId: string) {
  const accountId = await idOf(db, itemId);
  const [first, second, third, fourth] = await rowIds(db, accountId);
  if (!first || !second || !third || !fourth) {
    throw new Error("choosing needs four rows");
  }
  await db.insert(reserveMark).values({
    householdId: household,
    accountId,
    isReserve: true,
    liquidity: "daily",
    updatedByUserId: person.id,
  });
  await db
    .update(bankAccount)
    .set({ label: "shared", sharedSince: SHARED_SINCE })
    .where(eq(bankAccount.id, accountId));
  await db.insert(transactionCategorization).values({
    transactionId: first,
    productSubcategoryId: SUBCATEGORY,
    categorizedByUserId: person.id,
  });
  await db
    .insert(internalTransferMark)
    .values({ transactionId: second, isInternalTransfer: true, markedByUserId: person.id });
  await db.insert(transactionLink).values({
    debitTransactionId: third,
    creditTransactionId: fourth,
    kind: "offset",
    linkedByUserId: person.id,
  });
  await db.insert(categorizationDeferral).values({ householdId: household, transactionId: first });
  await db.insert(transactionLinkDismissal).values({
    householdId: household,
    debitTransactionId: first,
    creditTransactionId: second,
  });
}

async function choicesOf(db: Database, household: string, itemId: string, name = NAME) {
  const account = await accountIn(db, itemId, name);
  const ids = await rowIds(db, account.id);
  const [mark] = await db
    .select()
    .from(reserveMark)
    .where(and(eq(reserveMark.householdId, household), eq(reserveMark.accountId, account.id)));
  const categories = await db.select().from(transactionCategorization);
  const transfers = await db.select().from(internalTransferMark);
  const links = await db.select().from(transactionLink);
  const deferrals = await db.select().from(categorizationDeferral);
  const dismissals = await db.select().from(transactionLinkDismissal);
  return {
    reserve: mark?.isReserve ?? false,
    sharedSince: account.sharedSince,
    categorized: categories.some((row) => ids.includes(row.transactionId)),
    transfer: transfers.some((row) => ids.includes(row.transactionId)),
    linked: links.some((row) => ids.includes(row.debitTransactionId)),
    deferred: deferrals.some((row) => ids.includes(row.transactionId)),
    dismissed: dismissals.some((row) => ids.includes(row.debitTransactionId)),
  };
}

const ALL = {
  reserve: true,
  sharedSince: SHARED_SINCE,
  categorized: true,
  transfer: true,
  linked: true,
  deferred: true,
  dismissed: true,
};
const NONE = {
  reserve: false,
  sharedSince: null,
  categorized: false,
  transfer: false,
  linked: false,
  deferred: false,
  dismissed: false,
};

async function markOf(db: Database, itemId: string) {
  const [mark] = await db
    .select()
    .from(reserveMark)
    .where(eq(reserveMark.accountId, await idOf(db, itemId)));
  return (
    mark && {
      isReserve: mark.isReserve,
      liquidity: mark.liquidity,
      institutionId: mark.institutionId,
    }
  );
}

// What a member says on one copy's first two rows and its reserve position.
async function say(
  db: Database,
  household: string,
  itemId: string,
  said: {
    isReserve: boolean;
    liquidity: "daily" | "not_daily";
    institutionId: string;
    subcategory: string;
    isInternalTransfer: boolean;
  },
) {
  const accountId = await idOf(db, itemId);
  const [first, second] = await rowIds(db, accountId);
  const { isReserve, liquidity, institutionId, subcategory, isInternalTransfer } = said;
  const mark = {
    isReserve,
    liquidity,
    institutionId,
    carriedFromAccountId: null,
    updatedAt: new Date(),
  };
  await db
    .insert(reserveMark)
    .values({ householdId: household, accountId, ...mark })
    .onConflictDoUpdate({ target: [reserveMark.householdId, reserveMark.accountId], set: mark });
  await db
    .insert(transactionCategorization)
    .values({ transactionId: first ?? "", productSubcategoryId: subcategory })
    .onConflictDoUpdate({
      target: transactionCategorization.transactionId,
      set: { productSubcategoryId: subcategory },
    });
  await db
    .insert(internalTransferMark)
    .values({ transactionId: second ?? "", isInternalTransfer })
    .onConflictDoUpdate({
      target: internalTransferMark.transactionId,
      set: { isInternalTransfer },
    });
}

async function saidOn(db: Database, itemId: string) {
  const [first, second] = await rowIds(db, await idOf(db, itemId));
  const [category] = await db
    .select()
    .from(transactionCategorization)
    .where(eq(transactionCategorization.transactionId, first ?? ""));
  const [transfer] = await db
    .select()
    .from(internalTransferMark)
    .where(eq(internalTransferMark.transactionId, second ?? ""));
  return {
    ...(await markOf(db, itemId)),
    subcategory: category?.productSubcategoryId,
    isInternalTransfer: transfer?.isInternalTransfer,
  };
}

const ONE_SAYS = {
  isReserve: false,
  liquidity: "daily",
  institutionId: "unlisted",
  subcategory: PRODUCT_SUBCATEGORIES[0].id,
  isInternalTransfer: false,
} as const;

const OTHER_SAYS = {
  isReserve: true,
  liquidity: "not_daily",
  institutionId: "itau",
  subcategory: PRODUCT_SUBCATEGORIES[1].id,
  isInternalTransfer: true,
} as const;

// Both counted, each with its rows, and not yet answered about.
async function bothCountedWithRows({ db, ana, bia }: Couple): Promise<Items> {
  const items: Items = { [FIRST]: [{ ...quiet, rows: 0 }], [OTHER]: [{ ...quiet, rows: 0 }] };
  await connect(db, items, ana, FIRST);
  await connect(db, items, bia, OTHER);
  await separateAccounts(await pairOf(db), ana.session, db);
  items[FIRST] = [busy];
  items[OTHER] = [busy];
  await syncAll(db, items);
  await askAgainAboutAccounts(await pairOf(db), ana.session, db);
  return items;
}

// Which of the items' copies the household counts; every other one must be
// held out as a copy of it.
async function countedAmong(
  db: Database,
  household: string,
  itemIds: readonly string[],
): Promise<string> {
  const copies = await Promise.all(itemIds.map((itemId) => accountIn(db, itemId, NAME)));
  const counted = copies.filter((copy) => copy.householdId === household);
  expect(counted).toHaveLength(1);
  const [one] = counted;
  for (const copy of copies.filter((each) => each !== one)) {
    expect(copy).toMatchObject({
      householdId: null,
      heldOutHouseholdId: household,
      sameAsAccountId: one?.id,
    });
  }
  return itemIds[copies.findIndex((copy) => copy === one)] ?? "";
}

const bothCounted = async (db: Database, household: string) => {
  for (const itemId of [FIRST, OTHER]) {
    expect(await accountIn(db, itemId, NAME)).toMatchObject({ householdId: household });
  }
};

const pairsSeenBy = (db: Database, person: SeededUser) =>
  listRepeatedPairs({ householdId: person.session.householdId }, person.session, db, new Date());

const answersSeenBy = (db: Database, person: SeededUser) =>
  listSeparateAnswers({ householdId: person.session.householdId }, person.session, db);

const pairOf = async (db: Database) => ({
  accountId: await idOf(db, OTHER),
  otherAccountId: await idOf(db, FIRST),
});

const connectionOf = async (db: Database, person: SeededUser) => {
  const [row] = await db
    .select({ id: bankConnection.id })
    .from(bankConnection)
    .where(eq(bankConnection.userId, person.id));
  return row?.id ?? "";
};

describe("a connection brings an account proven to be one already here", () => {
  it.each([
    [
      "closed",
      async (db: Database, items: Items) => {
        items[FIRST] = [];
        await syncAll(db, items);
      },
      undefined,
    ],
    ["out of date", () => Promise.resolve(), { [FIRST]: daysAgo(5) }],
  ])("takes the place of a %s copy, with the household's choices", async (_state, age, readAt) => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST, readAt);
      await choose(db, ana, household, FIRST);
      await age(db, items);

      const outcome = await connect(db, items, bia, OTHER);

      expect(outcome).toMatchObject({
        heldOut: [],
        tookOver: [{ accountName: NAME, personName: "Ana", isOwn: false }],
      });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);
    });
  });

  it("is left out when the copy here is open and up to date, which keeps its choices", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await choose(db, ana, household, FIRST);

      const outcome = await connect(db, items, bia, OTHER);

      expect(outcome).toMatchObject({ heldOut: [{ personName: "Ana" }], tookOver: [] });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await choicesOf(db, household, FIRST)).toEqual(ALL);
      expect(await choicesOf(db, household, OTHER)).toEqual(NONE);
    });
  });

  it("takes the place of a closed copy when a swapped Item ID brings it", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [other], [REMADE]: [other, busy] };
      await connect(db, items, ana, FIRST);
      await choose(db, ana, household, FIRST);
      const { connectionId } = await connect(db, items, bia, OTHER);
      items[FIRST] = [];
      await syncAll(db, items);

      const outcome = await replaceConnectionItem(
        { connectionId, providerItemId: REMADE },
        bia.session,
        db,
        depsOf(items),
      );

      expect(outcome).toMatchObject({ status: "ok", heldOut: [], tookOver: [{ isOwn: false }] });
      expect(await countedAmong(db, household, [FIRST, REMADE])).toBe(REMADE);
      expect(await choicesOf(db, household, REMADE)).toEqual(ALL);
    });
  });

  it("is only asked about when it is only alike, and nothing is carried", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [quiet], [OTHER]: [quiet] };
      await connect(db, items, ana, FIRST);
      const accountId = await idOf(db, FIRST);
      await db.insert(reserveMark).values({ householdId: household, accountId, isReserve: true });

      await connect(db, items, bia, OTHER);

      await bothCounted(db, household);
      expect(await pairsSeenBy(db, ana)).toHaveLength(1);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(false);
    });
  });
});

describe("two counted accounts turn out to be one", () => {
  async function connectQuiet({ db, ana, bia }: Couple, readAt?: ReadAt) {
    const items: Items = { [FIRST]: [quiet], [OTHER]: [quiet] };
    await connect(db, items, ana, FIRST, readAt);
    await connect(db, items, bia, OTHER);
    return items;
  }

  async function markNewer({ db, bia, household }: Couple) {
    const accountId = await idOf(db, OTHER);
    await db.insert(reserveMark).values({
      householdId: household,
      accountId,
      isReserve: true,
      updatedByUserId: bia.id,
    });
    await db
      .update(bankAccount)
      .set({ label: "shared", sharedSince: SHARED_SINCE })
      .where(eq(bankAccount.id, accountId));
  }

  it("keeps the reserve and joint marks of the one the daily sync leaves out", async () => {
    await withCouple(async (couple) => {
      const { db, household } = couple;
      const items = await connectQuiet(couple);
      await markNewer(couple);
      items[FIRST] = [busy];
      items[OTHER] = [busy];

      await syncAll(db, items);
      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await choicesOf(db, household, FIRST)).toMatchObject({
        reserve: true,
        sharedSince: SHARED_SINCE,
      });
    });
  });

  it("gives the one that stays every choice it did not have", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [{ ...quiet, rows: 0 }], [OTHER]: [{ ...quiet, rows: 0 }] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      items[OTHER] = [busy];
      await syncAll(db, items);
      await choose(db, bia, household, OTHER);
      items[FIRST] = [busy];

      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await choicesOf(db, household, FIRST)).toEqual(ALL);
    });
  });

  it("keeps them when a member answers it is the same account", async () => {
    await withCouple(async (couple) => {
      const { db, ana, household } = couple;
      await connectQuiet(couple);
      await markNewer(couple);

      const outcome = await mergeRepeatedAccounts(await pairOf(db), ana.session, db);

      expect(outcome).toMatchObject({ status: "ok", held: { personName: "Bia" } });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await choicesOf(db, household, FIRST)).toMatchObject({
        reserve: true,
        sharedSince: SHARED_SINCE,
      });
    });
  });

  it("leaves out the older one when it is the one out of date", async () => {
    await withCouple(async (couple) => {
      const { db, ana, household } = couple;
      await connectQuiet(couple, { [FIRST]: daysAgo(5) });

      const outcome = await mergeRepeatedAccounts(await pairOf(db), ana.session, db);

      expect(outcome).toMatchObject({ status: "ok", held: { personName: "Ana" } });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
    });
  });
});

describe("they are different accounts", () => {
  const cdb = { name: "CDB", type: "investment", dueDate: "2030-01-10", balance: 100 };

  it("adds a look-alike with no confirmation, and can be asked about again", async () => {
    await withCouple(async ({ db, ana, bia, caio, household }) => {
      const items: Items = { [FIRST]: [cdb], [OTHER]: [cdb, other] };
      await connect(db, items, ana, FIRST);

      const added = await add(db, items, ana, OTHER);

      expect(added).toMatchObject({ status: "ok", lookAlikes: [{ accountName: "CDB" }] });
      const [pair] = await pairsSeenBy(db, ana);
      const answer = {
        accountId: pair?.newer.accountId ?? "",
        otherAccountId: pair?.older.accountId ?? "",
      };
      expect(await separateAccounts(answer, ana.session, db)).toEqual({ status: "ok" });
      expect(await pairsSeenBy(db, ana)).toEqual([]);
      expect(await answersSeenBy(db, bia)).toMatchObject([
        { older: { accountName: "CDB", personName: "Ana" }, newer: { accountName: "CDB" } },
      ]);

      expect(await askAgainAboutAccounts(answer, caio.session, db)).toEqual({ status: "ok" });

      expect(await answersSeenBy(db, ana)).toEqual([]);
      expect(await pairsSeenBy(db, ana)).toHaveLength(1);
      expect(await askAgainAboutAccounts(answer, caio.session, db)).toEqual({
        status: "not_found",
      });
      for (const itemId of [FIRST, OTHER]) {
        expect(await accountIn(db, itemId, "CDB")).toMatchObject({ householdId: household });
      }
    });
  });

  it("isolation: household B neither lists household A's answers nor asks again", async () => {
    await withCouple(async ({ db, ana, bia, household, householdB }) => {
      const items: Items = { [FIRST]: [quiet], [OTHER]: [quiet] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const pair = await pairOf(db);
      await separateAccounts(pair, ana.session, db);
      const stranger = await seedUser(db, "Dora", householdB, "member");

      expect(await answersSeenBy(db, stranger)).toEqual([]);
      expect(await askAgainAboutAccounts(pair, stranger.session, db)).toEqual({
        status: "not_found",
      });
      expect(
        await askAgainAboutAccounts(pair, inHouseholdOf(stranger, household).session, db),
      ).toEqual({ status: "not_found" });
      expect(await answersSeenBy(db, ana)).toHaveLength(1);
    });
  });
});

describe("counted as another account", () => {
  async function takenOver(couple: Couple) {
    const { db, ana, bia, household } = couple;
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
    await connect(db, items, ana, FIRST);
    await connect(db, items, bia, OTHER);
    await choose(db, ana, household, FIRST);
    items[FIRST] = [];
    await syncAll(db, items);
    return items;
  }

  it("takes back the reserve mark the other got from it, and nothing else", async () => {
    await withCouple(async (couple) => {
      const { db, ana, household } = couple;
      await takenOver(couple);

      await countHeldAccount(await idOf(db, FIRST), ana.session, db);

      expect(await choicesOf(db, household, FIRST)).toEqual(ALL);
      expect(await choicesOf(db, household, OTHER)).toEqual({ ...ALL, reserve: false });
    });
  });

  it("leaves a reserve mark a member set again since", async () => {
    await withCouple(async (couple) => {
      const { db, ana, household } = couple;
      await takenOver(couple);
      const accountId = await idOf(db, OTHER);
      await db
        .update(reserveMark)
        .set({ carriedFromAccountId: null, updatedAt: new Date(Date.now() + 1000) })
        .where(eq(reserveMark.accountId, accountId));

      await countHeldAccount(await idOf(db, FIRST), ana.session, db);

      expect((await choicesOf(db, household, OTHER)).reserve).toBe(true);
    });
  });

  it("takes it off the returning copy when that is the one that got it", async () => {
    await withCouple(async (couple) => {
      const { db, bia, household } = couple;
      const items = await takenOver(couple);
      items[FIRST] = [busy];
      await syncAll(db, items);
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);

      await countHeldAccount(await idOf(db, OTHER), bia.session, db);

      expect((await choicesOf(db, household, FIRST)).reserve).toBe(true);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(false);
    });
  });
});

describe("the counted copy closes", () => {
  it("hands its place to a live copy at that sync, and takes it back when it reopens", async () => {
    await withCouple(async ({ db, ana, bia, caio, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, THIRD);
      await choose(db, ana, household, FIRST);

      items[FIRST] = [];
      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);

      items[FIRST] = [busy];
      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(FIRST);
      expect(await choicesOf(db, household, FIRST)).toEqual(ALL);
    });
  });

  it("hands its place to a live copy when a swap comes without it", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy, other], [OTHER]: [busy], [REMADE]: [other] };
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);

      const outcome = await replaceConnectionItem(
        { connectionId, providerItemId: REMADE },
        ana.session,
        db,
        depsOf(items),
      );

      expect(outcome).toMatchObject({ status: "ok", closed: { accounts: 1 } });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);
    });
  });
});

describe("the counted copy goes out of date", () => {
  async function connected({ db, ana, bia, caio, household }: Couple) {
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
    await connect(db, items, ana, FIRST);
    await connect(db, items, bia, OTHER);
    await connect(db, items, caio, THIRD);
    await choose(db, ana, household, FIRST);
    return items;
  }

  it("is replaced by a current one, and takes its place back once read again", async () => {
    await withCouple(async (couple) => {
      const { db, household } = couple;
      const items = await connected(couple);

      await syncAll(db, items, { [FIRST]: daysAgo(5), [OTHER]: daysAgo(0), [THIRD]: daysAgo(9) });

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);

      await syncAll(db, items, { [FIRST]: daysAgo(0), [OTHER]: daysAgo(0), [THIRD]: daysAgo(9) });

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(FIRST);
    });
  });

  it("is replaced by a manual sync, which also reads the connection left out", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER, { [OTHER]: daysAgo(9) });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);

      await syncHouseholdNow(
        ana.session,
        db,
        depsOf(items, new Set(), { [FIRST]: daysAgo(5), [OTHER]: daysAgo(0) }),
        { deadline: new Date(Date.now() + 120_000), timeZone: "America/Sao_Paulo" },
      );

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
    });
  });

  it("counts the latest read while every copy is out of date", async () => {
    await withCouple(async (couple) => {
      const { db, household } = couple;
      const items = await connected(couple);

      await syncAll(db, items, { [FIRST]: daysAgo(10), [OTHER]: daysAgo(4), [THIRD]: daysAgo(20) });

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);

      await syncAll(db, items, { [FIRST]: daysAgo(3), [OTHER]: daysAgo(4), [THIRD]: daysAgo(20) });

      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(FIRST);
    });
  });
});

type Goes = (couple: Couple, person: SeededUser, accountId: string) => Promise<unknown>;

const WAYS: [string, Goes][] = [
  [
    "its connection is deleted",
    async ({ db }, person) => {
      expect(await deleteConnection(await connectionOf(db, person), person.session, db)).toEqual({
        status: "ok",
      });
    },
  ],
  [
    "its owner's user is deleted",
    async ({ db, householdB }, person) => {
      await db.delete(organization).where(eq(organization.id, householdB));
      await db.delete(user).where(eq(user.id, person.id));
    },
  ],
  [
    "its owner leaves the household",
    ({ db, household }, person) =>
      db
        .delete(member)
        .where(and(eq(member.userId, person.id), eq(member.organizationId, household))),
  ],
  [
    "its owner moves it to another household",
    ({ db, householdB }, person, accountId) =>
      moveAccount({ accountId, householdId: householdB }, person.session, db),
  ],
];

describe("a copy that is out goes", () => {
  const ways: [string, (couple: Couple) => Promise<unknown>][] = [
    ["it closes", ({ db }) => syncAll(db, { [FIRST]: [busy], [OTHER]: [] })],
    ...WAYS.map(([way, goes]): [string, (couple: Couple) => Promise<unknown>] => [
      way,
      async (couple) => goes(couple, couple.bia, await idOf(couple.db, OTHER)),
    ]),
  ];

  it.each(ways)("changes nothing when %s", async (_way, goes) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household } = couple;
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);

      await goes(couple);

      expect(await accountIn(db, FIRST, NAME)).toMatchObject({ householdId: household });
      expect(await choicesOf(db, household, FIRST)).toEqual(ALL);
    });
  });
});

describe("the counted copy goes", () => {
  it.each(WAYS)("hands over, with its choices, when %s", async (way, goes) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, caio, household } = couple;
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, bia, FIRST);
      await connect(db, items, ana, OTHER);
      await connect(db, items, caio, THIRD);
      // Made after the copies were left out.
      await choose(db, bia, household, FIRST);

      await goes(couple, bia, await idOf(db, FIRST));

      expect(await countedAmong(db, household, [OTHER, THIRD])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);
      const [mark] = await db
        .select()
        .from(reserveMark)
        .where(eq(reserveMark.accountId, await idOf(db, OTHER)));
      expect(mark?.updatedByUserId).toBe(way === "its owner's user is deleted" ? null : bia.id);
    });
  });
});

describe("an account moved into a household that has it", () => {
  async function inTwoHouseholds(
    { db, ana, userB, caio, household }: Couple,
    readAt?: ReadAt,
  ): Promise<Items> {
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
    await connect(db, items, ana, FIRST, readAt);
    await choose(db, ana, household, FIRST);
    await connect(db, items, userB, OTHER);
    if (readAt) {
      await connect(db, items, caio, THIRD, { [THIRD]: daysAgo(9) });
    }
    return items;
  }

  const move = async ({ db, bia, household }: Couple, confirmation?: "move") =>
    moveAccount(
      { accountId: await idOf(db, OTHER), householdId: household, confirmation },
      bia.session,
      db,
    );

  it.each(["closed", "out of date"])(
    "takes the place of a %s copy without asking",
    async (state) => {
      await withCouple(async (couple) => {
        const { db, household } = couple;
        const items = await inTwoHouseholds(
          couple,
          state === "out of date" ? { [FIRST]: daysAgo(5) } : undefined,
        );
        if (state === "closed") {
          items[FIRST] = [];
          await syncAll(db, items);
        }

        expect(await move(couple)).toEqual({ status: "ok" });

        const copies = state === "closed" ? [FIRST, OTHER] : [FIRST, OTHER, THIRD];
        expect(await countedAmong(db, household, copies)).toBe(OTHER);
        expect(await choicesOf(db, household, OTHER)).toEqual(ALL);
      });
    },
  );

  it("asks when the moved one is only older and both are live", async () => {
    await withCouple(async ({ db, ana, bia, userB, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, userB, OTHER);
      await connect(db, items, ana, FIRST);
      const move = async (confirmation?: "move") =>
        moveAccount(
          { accountId: await idOf(db, OTHER), householdId: household, confirmation },
          bia.session,
          db,
        );

      expect(await move()).toEqual({ status: "already_in_household", personName: "Ana" });
      expect(await move("move")).toEqual({ status: "ok" });

      await bothCounted(db, household);
    });
  });

  it("asks when the copy here counts, and confirming makes it another account", async () => {
    await withCouple(async (couple) => {
      const { db, household } = couple;
      await inTwoHouseholds(couple);

      expect(await move(couple)).toEqual({ status: "already_in_household", personName: "Ana" });
      expect(await move(couple, "move")).toEqual({ status: "ok" });

      await bothCounted(db, household);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(false);
    });
  });
});

describe("what another household chose", () => {
  it("isolation: its reserve mark and subcategories are not carried", async () => {
    await withCouple(async ({ db, ana, bia, household, householdB }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const accountId = await idOf(db, FIRST);
      const [first] = await rowIds(db, accountId);
      const [own] = await db
        .insert(householdSubcategory)
        .values({ householdId: householdB, categoryId: "other", name: "Nossa", kind: "variable" })
        .returning();
      await db.insert(reserveMark).values({ householdId: householdB, accountId, isReserve: true });
      await db.insert(transactionCategorization).values({
        transactionId: first ?? "",
        householdSubcategoryId: own?.id,
        subcategoryHouseholdId: householdB,
      });
      await db
        .insert(categorizationDeferral)
        .values({ householdId: householdB, transactionId: first ?? "" });

      items[FIRST] = [];
      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toMatchObject({
        reserve: false,
        categorized: false,
      });
      expect(await db.select().from(reserveMark)).toHaveLength(1);
      expect(await db.select().from(categorizationDeferral)).toHaveLength(1);
    });
  });
});

describe("a copy's sync while the counted one is deleted", () => {
  it("ends with exactly one copy counting", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);

      const [deleted] = await Promise.all([
        deleteConnection(await connectionOf(db, ana), ana.session, db),
        syncAll(db, items),
      ]);

      expect(deleted).toEqual({ status: "ok" });
      expect(await countedAmong(db, household, [OTHER])).toBe(OTHER);
    });
  });
});

describe("choices that differ", () => {
  it("keeps what the one that stays says, and its reserve mark from the other", async () => {
    await withCouple(async (couple) => {
      const { db, ana, household } = couple;
      await bothCountedWithRows(couple);
      await say(db, household, FIRST, ONE_SAYS);
      await say(db, household, OTHER, OTHER_SAYS);

      await mergeRepeatedAccounts(await pairOf(db), ana.session, db);

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await saidOn(db, FIRST)).toEqual({ ...ONE_SAYS, isReserve: true });
    });
  });

  it.each([
    ["reopens", { [FIRST]: [] as Items[string] }, undefined],
    ["is read again", {}, { [FIRST]: daysAgo(5) }],
  ])("returns what was said on the replacement when the original %s", async (_, gone, readAt) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household } = couple;
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await say(db, household, FIRST, { ...ONE_SAYS, isReserve: true });
      await syncAll(db, { ...items, ...gone }, readAt);
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      await say(db, household, OTHER, OTHER_SAYS);

      await syncAll(db, items, { [FIRST]: daysAgo(0) });

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect(await saidOn(db, FIRST)).toEqual(OTHER_SAYS);
    });
  });
});

describe("taking a reserve mark back", () => {
  it("leaves the account's own liquidity and institution", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household } = couple;
      await bothCountedWithRows(couple);
      await say(db, household, FIRST, ONE_SAYS);
      await say(db, household, OTHER, OTHER_SAYS);
      await mergeRepeatedAccounts(await pairOf(db), ana.session, db);

      await countHeldAccount(await idOf(db, OTHER), bia.session, db);

      expect(await markOf(db, FIRST)).toEqual({
        isReserve: false,
        liquidity: "daily",
        institutionId: "unlisted",
      });
      expect((await markOf(db, OTHER))?.isReserve).toBe(true);
    });
  });

  it("leaves the original in the reserve after the replacement was edited", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      await syncAll(db, items, { [FIRST]: daysAgo(5) });
      await db
        .update(reserveMark)
        .set({ liquidity: "not_daily", carriedFromAccountId: null, updatedAt: new Date() })
        .where(eq(reserveMark.accountId, await idOf(db, OTHER)));
      await syncAll(db, items, { [FIRST]: daysAgo(0) });
      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);

      await countHeldAccount(await idOf(db, OTHER), bia.session, db);

      expect(await markOf(db, FIRST)).toMatchObject({ isReserve: true, liquidity: "not_daily" });
      expect(await markOf(db, OTHER)).toMatchObject({ isReserve: true, liquidity: "not_daily" });
    });
  });

  it("happens after the original's own mark was edited", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      await syncAll(db, items, { [FIRST]: daysAgo(5) });
      await syncAll(db, items, { [FIRST]: daysAgo(0) });
      await say(db, household, FIRST, { ...ONE_SAYS, isReserve: true });

      await countHeldAccount(await idOf(db, OTHER), bia.session, db);

      expect((await markOf(db, FIRST))?.isReserve).toBe(true);
      expect((await markOf(db, OTHER))?.isReserve).toBe(false);
    });
  });

  it.each([
    { undone: FIRST, back: {} },
    { undone: THIRD, back: { [FIRST]: daysAgo(0) } },
  ])("follows a mark through a third copy ($undone undone)", async ({ undone, back }) => {
    await withCouple(async ({ db, ana, bia, caio, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, THIRD);
      await say(db, household, FIRST, { ...ONE_SAYS, isReserve: true });
      await syncAll(db, items, { [FIRST]: daysAgo(5) });
      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(OTHER);
      await syncAll(db, items, { [FIRST]: daysAgo(5), [OTHER]: daysAgo(4) });
      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(THIRD);
      await syncAll(db, items, { [FIRST]: daysAgo(5), [OTHER]: daysAgo(4), ...back });

      const owner = undone === FIRST ? ana : caio;
      await countHeldAccount(await idOf(db, undone), owner.session, db);

      expect((await markOf(db, FIRST))?.isReserve).toBe(true);
      expect((await markOf(db, THIRD))?.isReserve).toBe(false);
    });
  });

  it("happens when a move confirms it is another account", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      await syncAll(db, items, { [FIRST]: daysAgo(5) });
      await syncAll(db, items, { [FIRST]: daysAgo(0) });
      expect((await markOf(db, OTHER))?.isReserve).toBe(true);

      expect(
        await moveAccount(
          { accountId: await idOf(db, OTHER), householdId: household, confirmation: "move" },
          bia.session,
          db,
        ),
      ).toEqual({ status: "ok" });

      await bothCounted(db, household);
      expect((await markOf(db, FIRST))?.isReserve).toBe(true);
      expect((await markOf(db, OTHER))?.isReserve).toBe(false);
    });
  });
});

describe("what a write says it did", () => {
  it("does not say an account took a place it then left", async () => {
    await withCouple(async ({ db, ana, bia, caio, household }) => {
      const items: Items = {
        [FIRST]: [busy],
        [OTHER]: [busy],
        [THIRD]: [busy],
        [REMADE]: [busy],
      };
      await connect(db, items, ana, FIRST);
      const { connectionId } = await connect(db, items, bia, OTHER);
      await connect(db, items, caio, THIRD);
      await countHeldAccount(await idOf(db, THIRD), caio.session, db);
      await db.delete(separateAccountPair);
      await db
        .update(bankAccount)
        .set({ createdAt: daysAgo(30) })
        .where(eq(bankAccount.id, await idOf(db, THIRD)));
      await db
        .update(bankAccount)
        .set({ closedAt: new Date(), balanceCentavos: 0 })
        .where(eq(bankAccount.id, await idOf(db, FIRST)));

      const outcome = await replaceConnectionItem(
        { connectionId, providerItemId: REMADE },
        bia.session,
        db,
        depsOf(items),
      );

      expect(outcome).toMatchObject({
        status: "ok",
        heldOut: [{ personName: "Caio" }],
        tookOver: [],
      });
      expect((await accountIn(db, THIRD, NAME)).householdId).toBe(household);
    });
  });
});

describe("a daily sync brings an account proven to be a closed one here", () => {
  it("counts it, with the household's choices", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [other] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      items[FIRST] = [];
      await syncAll(db, items);
      items[OTHER] = [other, busy];

      await syncAll(db, items);

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      expect(await choicesOf(db, household, OTHER)).toEqual(ALL);
    });
  });
});

describe("a move of a copy left out while a sync elects it", () => {
  async function leftOut({ db, ana, bia, household }: Couple) {
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
    await connect(db, items, ana, FIRST);
    await connect(db, items, bia, OTHER);
    await choose(db, ana, household, FIRST);
    return { countedId: await idOf(db, FIRST), heldId: await idOf(db, OTHER) };
  }

  it("takes nothing of the household with it", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household, householdB } = couple;
      const { countedId, heldId } = await leftOut(couple);
      let electing: Promise<boolean> | undefined;

      await db.transaction(async (moving) => {
        await createSyncUserRepository(bia.scope).moveAccount(moving, heldId, {
          householdId: householdB,
        });
        electing = db.transaction((tx) =>
          createHouseholdAccountsRepository({ householdId: household }, ana.scope).takePlace(
            tx,
            countedId,
            heldId,
          ),
        );
        await new Promise((resolve) => setTimeout(resolve, 500));
      });

      expect(await electing).toBe(false);
      expect(await choicesOf(db, household, OTHER)).toEqual(NONE);
      expect(await accountIn(db, OTHER, NAME)).toMatchObject({
        householdId: householdB,
        label: "individual",
      });
    });
  });

  it("waits for the household that holds it out", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household, householdB } = couple;
      const { heldId } = await leftOut(couple);
      let settled = false;
      let moving: Promise<unknown> | undefined;

      await db.transaction(async (tx) => {
        await createHouseholdAccountsRepository({ householdId: household }, ana.scope).lockAccounts(
          tx,
        );
        moving = moveAccount({ accountId: heldId, householdId: householdB }, bia.session, db).then(
          (outcome) => {
            settled = true;
            return outcome;
          },
        );
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(settled).toBe(false);
      });

      expect(await moving).toEqual({ status: "ok" });
    });
  });
});

describe("the trigger picks among the copies left out as the rule does", () => {
  const MINUTE = 60_000;
  const readAgo = (ms: number) => new Date(Date.now() - ms);

  it.each([
    [
      "the up-to-date one before an older copy just out of date",
      STALE_AFTER_MS + MINUTE,
      STALE_AFTER_MS - MINUTE,
      THIRD,
    ],
    [
      "the latest read when both are out of date",
      STALE_AFTER_MS + 120 * MINUTE,
      STALE_AFTER_MS + MINUTE,
      THIRD,
    ],
    [
      "the oldest when both are just up to date",
      STALE_AFTER_MS - MINUTE,
      STALE_AFTER_MS - 120 * MINUTE,
      OTHER,
    ],
  ])("%s", async (_, olderAge, newerAge, expected) => {
    await withCouple(async ({ db, ana, bia, caio, household }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, THIRD);
      for (const [person, age] of [
        [bia, olderAge],
        [caio, newerAge],
      ] as const) {
        await db
          .update(bankConnection)
          .set({ providerUpdatedAt: readAgo(age) })
          .where(eq(bankConnection.userId, person.id));
      }

      await deleteConnection(await connectionOf(db, ana), ana.session, db);

      expect(await countedAmong(db, household, [OTHER, THIRD])).toBe(expected);
    });
  });
});

const connectionsGo: [string, (couple: Couple) => Promise<unknown>][] = [
  [
    "is deleted",
    async ({ db, ana }) => deleteConnection(await connectionOf(db, ana), ana.session, db),
  ],
  [
    "moves away",
    async ({ db, ana, householdB }) =>
      moveAccount({ accountId: await idOf(db, FIRST), householdId: householdB }, ana.session, db),
  ],
];

describe("where a reserve mark came from", () => {
  async function thirdCopyOfAGoneOne(couple: Couple, goes: (couple: Couple) => Promise<unknown>) {
    const { db, ana, bia, caio, household, householdB } = couple;
    await joinHousehold(db, ana.id, householdB, "member");
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
    await connect(db, items, ana, FIRST);
    await connect(db, items, bia, OTHER);
    await connect(db, items, caio, THIRD);
    await choose(db, ana, household, FIRST);
    await goes(couple);
    expect(await countedAmong(db, household, [OTHER, THIRD])).toBe(OTHER);
    await syncAll(db, items, { [OTHER]: daysAgo(5) });
    expect(await countedAmong(db, household, [OTHER, THIRD])).toBe(THIRD);
  }

  it.each(connectionsGo)(
    "is the copy that took its place when the first one %s",
    async (_, goes) => {
      await withCouple(async (couple) => {
        const { db, bia, household } = couple;
        await thirdCopyOfAGoneOne(couple, goes);

        await countHeldAccount(await idOf(db, OTHER), bia.session, db);

        expect((await choicesOf(db, household, OTHER)).reserve).toBe(true);
        expect((await choicesOf(db, household, THIRD)).reserve).toBe(false);
      });
    },
  );

  it("leaves one mark when the one that moved away comes back as another account", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household, householdB } = couple;
      await joinHousehold(db, ana.id, householdB, "member");
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      const accountId = await idOf(db, FIRST);
      await moveAccount({ accountId, householdId: householdB }, ana.session, db);

      expect(
        await moveAccount(
          { accountId, householdId: household, confirmation: "move" },
          ana.session,
          db,
        ),
      ).toEqual({ status: "ok" });

      await bothCounted(db, household);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(true);
      expect((await choicesOf(db, household, FIRST)).reserve).toBe(false);
    });
  });

  it.each([
    [
      "their connection is deleted",
      async ({ db, bia }: Couple) => deleteConnection(await connectionOf(db, bia), bia.session, db),
    ],
    ["their user is deleted", ({ db, bia }: Couple) => db.delete(user).where(eq(user.id, bia.id))],
  ])("names no deleted account after %s with no copy to take its place", async (_, goes) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, caio, household } = couple;
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, bia, FIRST);
      await connect(db, items, ana, OTHER);
      await connect(db, items, caio, THIRD);
      await choose(db, bia, household, FIRST);
      items[FIRST] = [];
      await syncAll(db, items);
      await syncAll(db, items, { [OTHER]: daysAgo(5) });
      expect(await countedAmong(db, household, [FIRST, OTHER, THIRD])).toBe(THIRD);
      const goneId = await idOf(db, FIRST);

      await goes(couple);

      const marks = await db.select().from(reserveMark);
      expect(marks.map((mark) => mark.carriedFromAccountId)).not.toContain(goneId);
      await countHeldAccount(await idOf(db, OTHER), ana.session, db);
      expect((await choicesOf(db, household, THIRD)).reserve).toBe(true);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(false);
    });
  });
});

describe("an account another household chose on, moved onto a copy here", () => {
  it("keeps what that household said, there and back", async () => {
    await withCouple(async ({ db, ana, household, householdB }) => {
      await joinHousehold(db, ana.id, householdB, "member");
      const anaInB = inHouseholdOf(ana, householdB);
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, anaInB, OTHER);
      await say(db, household, FIRST, { ...ONE_SAYS, isReserve: true });
      await say(db, householdB, OTHER, OTHER_SAYS);
      const [first, , third] = await rowIds(db, await idOf(db, FIRST));
      const [, , otherThird, otherFourth] = await rowIds(db, await idOf(db, OTHER));
      const link = { kind: "offset" as const, linkedByUserId: ana.id };
      await db.insert(transactionLink).values([
        { ...link, debitTransactionId: third ?? "", creditTransactionId: first ?? "" },
        { ...link, debitTransactionId: otherThird ?? "", creditTransactionId: otherFourth ?? "" },
      ]);
      await syncAll(db, items, { [FIRST]: daysAgo(5) });
      const accountId = await idOf(db, OTHER);
      const saidInB = async () => ({
        ...(await saidOn(db, OTHER)),
        links: (await db.select().from(transactionLink))
          .filter((row) => row.debitTransactionId === otherThird)
          .map((row) => row.creditTransactionId),
      });
      const kept = {
        subcategory: OTHER_SAYS.subcategory,
        isInternalTransfer: OTHER_SAYS.isInternalTransfer,
        links: [otherFourth],
      };
      expect(await moveAccount({ accountId, householdId: household }, ana.session, db)).toEqual({
        status: "ok",
      });

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(OTHER);
      expect(await saidInB()).toMatchObject(kept);
      expect((await choicesOf(db, household, OTHER)).reserve).toBe(true);

      await moveAccount({ accountId, householdId: householdB }, ana.session, db);

      expect(await saidInB()).toMatchObject(kept);
    });
  });
});

describe("links when only the copy that goes was counting", () => {
  async function linkedOnBoth(couple: Couple, onCounted: boolean) {
    const { db, ana, bia } = couple;
    const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
    await connect(db, items, ana, FIRST);
    await connect(db, items, bia, OTHER);
    const [first, second] = await rowIds(db, await idOf(db, FIRST));
    const [mine, counterpart, third] = await rowIds(db, await idOf(db, OTHER));
    await db.insert(transactionLink).values({
      debitTransactionId: mine ?? "",
      creditTransactionId: third ?? "",
      kind: "offset",
    });
    if (onCounted) {
      await db.insert(transactionLink).values({
        debitTransactionId: first ?? "",
        creditTransactionId: second ?? "",
        kind: "offset",
      });
    }
    await deleteConnection(await connectionOf(db, ana), ana.session, db);
    const links = await db.select().from(transactionLink);
    return {
      links: links.map((row) => [row.debitTransactionId, row.creditTransactionId]),
      replaced: [mine, third],
      carried: [mine, counterpart],
    };
  }

  it("replaces an older link with the one made on the counted copy", async () => {
    await withCouple(async (couple) => {
      const { links, carried } = await linkedOnBoth(couple, true);

      expect(links).toEqual([carried]);
    });
  });

  it("keeps a link with nothing to take its place", async () => {
    await withCouple(async (couple) => {
      const { links, replaced } = await linkedOnBoth(couple, false);

      expect(links).toEqual([replaced]);
    });
  });
});

describe("a change of roles while the household's accounts are written", () => {
  type Write = (couple: Couple, items: Items, owner: SeededUser) => Promise<unknown>;
  const writes: [string, Write, object][] = [
    ["a sync", ({ db }, items) => syncAll(db, items), { synced: 1, failed: 0 }],
    ["a new connection", ({ db }, items, owner) => add(db, items, owner, OTHER), { status: "ok" }],
    [
      "an answer about accounts",
      async ({ db }, _, owner) => {
        const accountId = await idOf(db, FIRST);
        return askAgainAboutAccounts({ accountId, otherAccountId: accountId }, owner.session, db);
      },
      { status: "not_found" },
    ],
  ];

  it.each(writes)("does not deadlock with %s", async (_, write, expected) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household } = couple;
      const rows = await db
        .select({ id: member.id, userId: member.userId })
        .from(member)
        .where(eq(member.organizationId, household))
        .orderBy(asc(member.id));
      const [lowest] = rows;
      const later = rows.findLast((row) => [ana.id, bia.id].includes(row.userId));
      const owner = later?.userId === ana.id ? ana : bia;
      if (!lowest || lowest.userId === owner.id) {
        throw new Error("the writer's member row must not be the first one");
      }
      const items: Items = { [FIRST]: [busy], [OTHER]: [other] };
      await connect(db, items, owner, FIRST);

      let writing: Promise<unknown> | undefined;
      await db.transaction(async (changing) => {
        await changing.select().from(member).where(eq(member.id, lowest.id)).for("update");
        writing = write(couple, items, owner);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await changing
          .select()
          .from(member)
          .where(eq(member.organizationId, household))
          .orderBy(asc(member.id))
          .for("update");
      });

      expect(await writing).toMatchObject(expected);
    });
  });
});

// Seeded with fixed ids: which copy becomes the origin depends on them, and the
// connections go in the order of their Item IDs.
describe("a person with several marked copies is erased", () => {
  type Copy = {
    id: string;
    itemId: string;
    owner: SeededUser;
    countedAs: string | null;
    origin: string | null;
  };

  async function seedCopies({ db, bia, household }: Couple, copies: Copy[]) {
    for (const { id, itemId, owner, countedAs } of copies) {
      const seeded = await seedSyncedConnection(db, owner, {
        household: { householdId: household },
        itemId,
        accounts: [seedAccount({ providerAccountId: id, providerItemId: itemId })],
      });
      await db
        .update(bankAccount)
        .set({
          id,
          ...(countedAs
            ? { householdId: null, heldOutHouseholdId: household, sameAsAccountId: countedAs }
            : {}),
        })
        .where(eq(bankAccount.id, seeded.accountIdsByProvider.get(id) ?? ""));
    }
    for (const { id, origin } of copies) {
      await db.insert(reserveMark).values({
        householdId: household,
        accountId: id,
        isReserve: true,
        carriedFromAccountId: origin,
        updatedByUserId: bia.id,
      });
    }
  }

  const onlyThePartnersLeft = [
    { accountId: "partner", isReserve: true, carriedFromAccountId: null },
  ];

  it("purges their connections with marks carried among their own copies", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia } = couple;
      const own = { owner: bia };
      await seedCopies(couple, [
        { ...own, id: "b-counted", itemId: "item-1", countedAs: null, origin: "c-origin" },
        { ...own, id: "c-origin", itemId: "item-0", countedAs: "b-counted", origin: null },
        { ...own, id: "a-last", itemId: "item-2", countedAs: "b-counted", origin: "c-origin" },
        { owner: ana, id: "partner", itemId: "item-3", countedAs: "b-counted", origin: "a-last" },
      ]);

      await db.transaction(async (tx) => {
        await tx.delete(member).where(eq(member.userId, bia.id));
        await tx.delete(bankConnection).where(eq(bankConnection.userId, bia.id));
        await tx.delete(user).where(eq(user.id, bia.id));
      });

      expect(await db.select().from(reserveMark)).toMatchObject(onlyThePartnersLeft);
    });
  });

  it("deletes their user with marks they authored on copies carried from another", async () => {
    await withCouple(async (couple) => {
      const { db, ana, bia } = couple;
      const own = { owner: bia };
      await seedCopies(couple, [
        { ...own, id: "b-counted", itemId: "item-0", countedAs: null, origin: "c-origin" },
        { ...own, id: "c-origin", itemId: "item-1", countedAs: "b-counted", origin: null },
        { owner: ana, id: "partner", itemId: "item-2", countedAs: "b-counted", origin: "c-origin" },
      ]);

      await db.delete(user).where(eq(user.id, bia.id));

      expect(await db.select().from(reserveMark)).toMatchObject(onlyThePartnersLeft);
    });
  });
});

describe("an account moved back with choices the household has since changed", () => {
  it("takes the choices of the copy that counted over those of the others", async () => {
    await withCouple(async ({ db, ana, bia, caio, household, householdB }) => {
      await joinHousehold(db, ana.id, householdB, "member");
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy], [THIRD]: [busy] };
      await connect(db, items, inHouseholdOf(ana, householdB), FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, THIRD);
      await syncAll(db, items, { [OTHER]: daysAgo(5), [THIRD]: daysAgo(6) });
      for (const itemId of [OTHER, THIRD]) {
        await db
          .update(bankAccount)
          .set({ householdId: household, heldOutHouseholdId: null, sameAsAccountId: null })
          .where(eq(bankAccount.id, await idOf(db, itemId)));
      }
      await say(db, household, OTHER, ONE_SAYS);
      await say(db, household, THIRD, OTHER_SAYS);

      expect(
        await moveAccount(
          { accountId: await idOf(db, FIRST), householdId: household },
          ana.session,
          db,
        ),
      ).toEqual({ status: "ok" });

      expect(await countedAmong(db, household, [OTHER, THIRD, FIRST])).toBe(FIRST);
      expect(await saidOn(db, FIRST)).toMatchObject({
        subcategory: ONE_SAYS.subcategory,
        isInternalTransfer: ONE_SAYS.isInternalTransfer,
      });
    });
  });

  it("is not in the reserve when the household took it out meanwhile", async () => {
    await withCouple(async ({ db, ana, bia, household, householdB }) => {
      await joinHousehold(db, ana.id, householdB, "member");
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await choose(db, ana, household, FIRST);
      const accountId = await idOf(db, FIRST);
      await moveAccount({ accountId, householdId: householdB }, ana.session, db);
      await db
        .update(reserveMark)
        .set({ isReserve: false, carriedFromAccountId: null })
        .where(eq(reserveMark.accountId, await idOf(db, OTHER)));
      await syncAll(db, items, { [OTHER]: daysAgo(5) });

      expect(await moveAccount({ accountId, householdId: household }, ana.session, db)).toEqual({
        status: "ok",
      });

      expect(await countedAmong(db, household, [FIRST, OTHER])).toBe(FIRST);
      expect((await choicesOf(db, household, FIRST)).reserve).toBe(false);
    });
  });
});
