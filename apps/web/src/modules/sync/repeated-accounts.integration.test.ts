import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member, organization, user } from "@/modules/auth/schema";
import type { Database } from "@/platform/db/client";

import {
  countHeldAccount,
  listRepeatedPairs,
  mergeRepeatedAccounts,
  separateAccounts,
} from "./repeated-accounts";
import { createHouseholdAccountsRepository, createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection, separateAccountPair } from "./schema";
import { deleteConnection, moveAccount, replaceConnectionItem } from "./service";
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
} from "./test/listed-items";
import {
  joinHousehold,
  seedUser,
  withTwoUsers,
  type SeededUser,
  type TwoUsers,
} from "./test/with-two-users";

const NAME = "Conjunta";
// One pending charge is all a quiet account shows.
const quiet = { name: NAME, rows: 1, balance: 500_000 };
const busy = { ...quiet, rows: 4 };
const copies = (listed: Partial<typeof quiet> = {}): Items => ({
  [FIRST]: [{ ...quiet, ...listed, holder: "ana" }],
  [OTHER]: [{ ...quiet, ...listed, holder: "bia" }],
});

type Couple = TwoUsers & { ana: SeededUser; bia: SeededUser; household: string };

// Two people of one household, each with a connection of their own.
async function withCouple(run: (couple: Couple) => Promise<void>): Promise<void> {
  await withTwoUsers(async (users) => {
    await joinHousehold(users.db, users.userB.id, users.householdA);
    await run({
      ...users,
      ana: users.userA,
      bia: inHouseholdOf(users.userB, users.householdA),
      household: users.householdA,
    });
  });
}

async function connect(db: Database, items: Items, person: SeededUser, itemId: string) {
  const outcome = await add(db, items, person, itemId, { confirmation: "leaveOut" });
  if (outcome.status !== "ok") {
    throw new Error(`expected a connection, got ${outcome.status}`);
  }
  return outcome;
}

const pairsSeenBy = (db: Database, person: SeededUser) =>
  listRepeatedPairs({ householdId: person.session.householdId }, person.session, db, new Date());

async function answerFor(db: Database, name = NAME) {
  const [older, newer] = [await accountIn(db, FIRST, name), await accountIn(db, OTHER, name)];
  return { accountId: newer.id, otherAccountId: older.id };
}

async function placeOf(db: Database, itemId: string, name = NAME) {
  const account = await accountIn(db, itemId, name);
  return {
    household: account.householdId,
    heldOutOf: account.heldOutHouseholdId,
    sameAs: account.sameAsAccountId,
  };
}

const counted = (household: string) => ({ household, heldOutOf: null, sameAs: null });

describe("a quiet joint account both people connected", () => {
  it("counts once after either of them answers it is the same", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies();
      await connect(db, items, ana, FIRST);
      const { lookAlikes } = await connect(db, items, bia, OTHER);
      expect(lookAlikes).toMatchObject([{ accountName: NAME, personName: "Ana", isOwn: false }]);

      const pairs = await pairsSeenBy(db, ana);
      expect(pairs).toEqual([
        {
          older: expect.objectContaining({ personName: "Ana", accountName: NAME }) as unknown,
          newer: expect.objectContaining({ personName: "Bia", accountName: NAME }) as unknown,
        },
      ]);

      const pair = await answerFor(db);
      expect(await mergeRepeatedAccounts(pair, ana.session, db)).toMatchObject({
        status: "ok",
        held: { personName: "Bia" },
      });
      await syncAll(db, items);

      expect(await placeOf(db, FIRST)).toEqual(counted(household));
      expect(await placeOf(db, OTHER)).toEqual({
        household: null,
        heldOutOf: household,
        sameAs: pair.otherAccountId,
      });
      expect(await pairsSeenBy(db, ana)).toEqual([]);
    });
  });

  it("keeps both, and stops asking, after they answer they are different", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies();
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);

      const { accountId, otherAccountId } = await answerFor(db);
      const swappedOrder = { accountId: otherAccountId, otherAccountId: accountId };
      expect(await separateAccounts(swappedOrder, bia.session, db)).toEqual({ status: "ok" });
      expect(await separateAccounts(swappedOrder, bia.session, db)).toEqual({
        status: "not_found",
      });

      items[FIRST] = [{ ...busy, holder: "ana" }];
      items[OTHER] = [{ ...busy, holder: "bia" }];
      await syncAll(db, items);

      expect(await pairsSeenBy(db, ana)).toEqual([]);
      expect(await placeOf(db, FIRST)).toEqual(counted(household));
      expect(await placeOf(db, OTHER)).toEqual(counted(household));
    });
  });

  it("is held out by the daily sync once its transactions prove it", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = { [FIRST]: [], [OTHER]: [] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);

      Object.assign(items, copies());
      await syncAll(db, items);
      expect(await pairsSeenBy(db, bia)).toHaveLength(1);

      Object.assign(items, copies({ rows: 4 }));
      await syncAll(db, items);
      await syncAll(db, items);

      const places = [await placeOf(db, FIRST), await placeOf(db, OTHER)];
      expect(places.filter((place) => place.household === household)).toHaveLength(1);
      expect(places.filter((place) => place.heldOutOf === household)).toHaveLength(1);
      expect(await pairsSeenBy(db, ana)).toEqual([]);
    });
  });
});

describe("answering about a pair", () => {
  it("answers nothing about accounts the comparison did not find repeated", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items: Items = {
        [FIRST]: [{ name: NAME, rows: 4, balance: 1 }],
        [OTHER]: [{ name: "Outra", rows: 4, amounts: 900, balance: 2 }],
      };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const mine = await accountIn(db, FIRST, NAME);
      const theirs = await accountIn(db, OTHER, "Outra");

      expect(
        await mergeRepeatedAccounts(
          { accountId: theirs.id, otherAccountId: mine.id },
          ana.session,
          db,
        ),
      ).toEqual({ status: "not_found" });
      expect(
        await mergeRepeatedAccounts(
          { accountId: theirs.id, otherAccountId: theirs.id },
          ana.session,
          db,
        ),
      ).toEqual({ status: "not_found" });
      expect(
        await separateAccounts({ accountId: theirs.id, otherAccountId: mine.id }, ana.session, db),
      ).toEqual({ status: "not_found" });
      expect(await placeOf(db, OTHER, "Outra")).toEqual(counted(household));
    });
  });

  it("isolation: household B neither sees, answers nor counts household A's accounts", async () => {
    await withCouple(async ({ db, ana, bia, household, householdB }) => {
      const stranger = await seedUser(db, "Caio", householdB, "member");
      const items = copies();
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const pair = await answerFor(db);

      expect(await pairsSeenBy(db, stranger)).toEqual([]);
      expect(await mergeRepeatedAccounts(pair, stranger.session, db)).toEqual({
        status: "not_found",
      });
      expect(await separateAccounts(pair, stranger.session, db)).toEqual({ status: "not_found" });
      expect(await db.select().from(separateAccountPair)).toEqual([]);

      await separateAccounts(pair, ana.session, db);
      const apartFor = (householdId: string) =>
        createHouseholdAccountsRepository({ householdId }, stranger.scope).listSeparatePairs(db);
      expect((await apartFor(household))(pair.accountId, pair.otherAccountId)).toBe(true);
      expect((await apartFor(householdB))(pair.accountId, pair.otherAccountId)).toBe(false);
      expect(await placeOf(db, OTHER)).toEqual(counted(household));
    });
  });

  it("needs a household the person still belongs to", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies();
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const caio = await seedUser(db, "Caio", household, "member");
      await db.delete(member).where(eq(member.userId, caio.id));

      expect(await mergeRepeatedAccounts(await answerFor(db), caio.session, db)).toEqual({
        status: "not_found",
      });
    });
  });
});

describe("an account held out by mistake", () => {
  it("is counted again by its owner alone, and stays", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies({ rows: 4 });
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const { accountId } = await answerFor(db);
      expect((await placeOf(db, OTHER)).heldOutOf).toBe(household);

      expect(await countHeldAccount(accountId, ana.session, db)).toEqual({ status: "not_found" });
      expect(await countHeldAccount(accountId, bia.session, db)).toEqual({
        status: "ok",
        accountName: NAME,
      });
      await syncAll(db, items);

      expect(await placeOf(db, OTHER)).toEqual(counted(household));
      expect(await pairsSeenBy(db, ana)).toEqual([]);
      expect(await countHeldAccount(accountId, bia.session, db)).toEqual({ status: "not_found" });
    });
  });

  it("stays when another copy takes the counted one's place", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const caio = await seedUser(db, "Caio", household, "member");
      const items: Items = { ...copies({ rows: 4 }), [REMADE]: [busy] };
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, REMADE);
      const { id } = await accountIn(db, REMADE, NAME);
      await countHeldAccount(id, caio.session, db);

      await deleteConnection(connectionId, ana.session, db);
      await syncAll(db, items);

      expect(await placeOf(db, OTHER)).toEqual(counted(household));
      expect(await placeOf(db, REMADE)).toEqual(counted(household));
    });
  });

  it("says why it is out, and names the other person only while they share it", async () => {
    await withCouple(async ({ db, ana, bia, household, householdB }) => {
      const items = copies({ rows: 4 });
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const heldOut = async () =>
        (await createSyncUserRepository(bia.scope).listOwnedAccounts(db))[0]?.heldOut;

      expect(await heldOut()).toEqual({
        householdId: household,
        householdName: "Household A",
        sameAs: {
          institutionName: "MeuPluggy",
          personName: "Ana",
          isOwn: false,
          closed: false,
        },
      });

      const { otherAccountId } = await answerFor(db);
      await joinHousehold(db, ana.id, householdB);
      await moveAccount({ accountId: otherAccountId, householdId: householdB }, ana.session, db);

      expect(await heldOut()).toBeNull();
    });
  });
});

describe("a held out account when the counted one goes", () => {
  // Bia's copy is the one counted here: a household keeps its only owner.
  type Leaves = (couple: Couple, countedId: string) => Promise<unknown>;
  const ways: [string, Leaves][] = [
    [
      "its connection is deleted",
      async ({ db, bia }) => {
        const [connection] = await db
          .select()
          .from(bankConnection)
          .where(eq(bankConnection.userId, bia.id));
        await deleteConnection(connection?.id ?? "", bia.session, db);
      },
    ],
    [
      "its owner's user is deleted",
      async ({ db, bia, householdB }) => {
        await db.delete(organization).where(eq(organization.id, householdB));
        await db.delete(user).where(eq(user.id, bia.id));
      },
    ],
    [
      "its owner leaves the household",
      ({ db, bia, household }) =>
        db
          .delete(member)
          .where(and(eq(member.userId, bia.id), eq(member.organizationId, household))),
    ],
    [
      "its owner moves it to another household",
      ({ db, bia, householdB }, accountId) =>
        moveAccount({ accountId, householdId: householdB }, bia.session, db),
    ],
  ];

  it.each(ways)("counts again when %s", async (_way, leave) => {
    await withCouple(async (couple) => {
      const { db, ana, bia, household } = couple;
      const items = copies({ rows: 4 });
      await connect(db, items, bia, FIRST);
      await connect(db, items, ana, OTHER);
      const { otherAccountId } = await answerFor(db);
      expect((await placeOf(db, OTHER)).household).toBeNull();

      await leave(couple, otherAccountId);

      expect(await placeOf(db, OTHER)).toEqual(counted(household));
    });
  });

  it("brings back one of several copies, and the others stay out as its copies", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const caio = await seedUser(db, "Caio", household, "member");
      const items: Items = { ...copies({ rows: 4 }), [REMADE]: [busy] };
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, REMADE);

      await deleteConnection(connectionId, ana.session, db);

      expect(await placeOf(db, OTHER)).toEqual(counted(household));
      expect(await placeOf(db, REMADE)).toEqual({
        household: null,
        heldOutOf: household,
        sameAs: (await accountIn(db, OTHER, NAME)).id,
      });
    });
  });

  it("brings back an open copy before a closed one", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const caio = await seedUser(db, "Caio", household, "member");
      const items: Items = { ...copies({ rows: 4 }), [REMADE]: [busy] };
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, REMADE);
      items[OTHER] = [];
      await syncAll(db, items);
      expect((await accountIn(db, OTHER, NAME)).closedAt).not.toBeNull();

      await deleteConnection(connectionId, ana.session, db);

      expect(await placeOf(db, REMADE)).toEqual(counted(household));
      expect((await placeOf(db, OTHER)).household).toBeNull();
    });
  });

  it.each(["connection", "person"] as const)(
    "lets a %s with two copies of it be deleted afterwards",
    async (deleted) => {
      await withCouple(async ({ db, ana, bia, householdB }) => {
        const relisted = { ...busy, name: "Conjunta nova" };
        const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
        const counting = await connect(db, items, ana, FIRST);
        const repeating = await connect(db, items, bia, OTHER);
        items[OTHER] = [relisted];
        await syncAll(db, items);
        expect((await placeOf(db, OTHER)).heldOutOf).not.toBeNull();
        expect((await placeOf(db, OTHER, relisted.name)).heldOutOf).not.toBeNull();

        await deleteConnection(counting.connectionId, ana.session, db);
        if (deleted === "connection") {
          expect(await deleteConnection(repeating.connectionId, bia.session, db)).toMatchObject({
            status: "ok",
          });
        } else {
          await db.delete(organization).where(eq(organization.id, householdB));
          await db.delete(user).where(eq(user.id, bia.id));
        }

        expect(await db.select().from(bankAccount)).toEqual([]);
      });
    },
  );

  it("is left where its owner put it when something else moved it meanwhile", async () => {
    await withCouple(async ({ db, ana, bia, householdB }) => {
      const items = copies({ rows: 4 });
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const { id } = await accountIn(db, OTHER, NAME);
      // What code from before these columns writes during a deploy.
      await db.update(bankAccount).set({ householdId: householdB }).where(eq(bankAccount.id, id));

      await deleteConnection(connectionId, ana.session, db);

      expect((await placeOf(db, OTHER)).household).toBe(householdB);
    });
  });

  it("follows the copy that takes the counted one's place", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const caio = await seedUser(db, "Caio", household, "member");
      const third = item(4);
      const items: Items = {
        [FIRST]: [quiet],
        [OTHER]: [busy],
        [third]: [{ ...busy, holder: "caio" }],
      };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      await connect(db, items, caio, third);
      expect((await placeOf(db, third)).heldOutOf).toBe(household);

      await mergeRepeatedAccounts(await answerFor(db), ana.session, db);

      const first = (await accountIn(db, FIRST, NAME)).id;
      expect(await placeOf(db, OTHER)).toMatchObject({ heldOutOf: household, sameAs: first });
      expect(await placeOf(db, third)).toMatchObject({ heldOutOf: household, sameAs: first });
    });
  });

  it("stops being held, and enters no household, when its own owner leaves first", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies({ rows: 4 });
      const { connectionId } = await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);
      const nowhere = { household: null, heldOutOf: null, sameAs: null };

      await db
        .delete(member)
        .where(and(eq(member.userId, bia.id), eq(member.organizationId, household)));
      expect(await placeOf(db, OTHER)).toEqual(nowhere);

      await deleteConnection(connectionId, ana.session, db);
      expect(await placeOf(db, OTHER)).toEqual(nowhere);
    });
  });

  it("stops being held when the household is deleted", async () => {
    await withCouple(async ({ db, ana, bia, household }) => {
      const items = copies({ rows: 4 });
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, OTHER);

      await db.delete(organization).where(eq(organization.id, household));

      expect(await placeOf(db, FIRST)).toMatchObject({ household: null });
      expect(await placeOf(db, OTHER)).toMatchObject({ household: null, heldOutOf: null });
    });
  });

  it("goes with a person who connected both copies", async () => {
    await withCouple(async ({ db, ana, bia, householdB }) => {
      const items = copies({ rows: 4 });
      await connect(db, items, bia, FIRST);
      await connect(db, items, bia, OTHER);
      expect((await placeOf(db, OTHER)).household).toBeNull();
      await db.delete(organization).where(eq(organization.id, householdB));

      await db.delete(user).where(eq(user.id, bia.id));

      expect(await db.select().from(bankAccount)).toEqual([]);
      expect(await db.select().from(user)).toMatchObject([{ id: ana.id }]);
    });
  });
});

describe("a person's own account in another household", () => {
  it("still counts in the household it is added to", async () => {
    await withTwoUsers(async ({ db, userA, householdA, householdB }) => {
      await joinHousehold(db, userA.id, householdB);
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, userA, FIRST);

      const { heldOut } = await connect(db, items, inHouseholdOf(userA, householdB), OTHER);

      expect(heldOut).toEqual([]);
      expect(await placeOf(db, FIRST)).toEqual(counted(householdA));
      expect(await placeOf(db, OTHER)).toEqual(counted(householdB));
    });
  });
});

describe("a person's own investment in two connections", () => {
  it("is named when a swapped Item ID brings it, and Contas asks about it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const cdb = { name: "CDB", type: "investment", dueDate: "2030-01-10", balance: 100 };
      const checking = { name: "Conta", rows: 4 };
      const items: Items = { [FIRST]: [cdb], [OTHER]: [checking], [REMADE]: [checking, cdb] };
      await connect(db, items, userA, FIRST);
      const { connectionId } = await connect(db, items, userA, OTHER);

      const outcome = await replaceConnectionItem(
        { connectionId, providerItemId: REMADE },
        userA.session,
        db,
        depsOf(items),
      );

      expect(outcome).toMatchObject({
        status: "ok",
        arrived: { accounts: 0, investments: 1 },
        heldOut: [],
        lookAlikes: [{ accountName: "CDB", institutionName: "MeuPluggy", isOwn: true }],
      });
      expect(await pairsSeenBy(db, userA)).toHaveLength(1);
    });
  });

  it("is asked about when a new connection's read brings it, and answered once", async () => {
    await withTwoUsers(async ({ db, userA, householdA }) => {
      const cdb = { name: "CDB", type: "investment", dueDate: "2030-01-10", balance: 100 };
      const items: Items = { [FIRST]: [cdb], [OTHER]: [{ name: "Conta", rows: 4 }] };
      await connect(db, items, userA, FIRST);
      await connect(db, items, userA, OTHER);
      items[OTHER] = [{ name: "Conta", rows: 4 }, cdb];

      await syncAll(db, items);

      expect(await pairsSeenBy(db, userA)).toHaveLength(1);
      expect(
        await mergeRepeatedAccounts(await answerFor(db, "CDB"), userA.session, db),
      ).toMatchObject({ status: "ok" });
      expect(await placeOf(db, FIRST, "CDB")).toEqual(counted(householdA));
      expect(await placeOf(db, OTHER, "CDB")).toMatchObject({ household: null });
    });
  });
});
