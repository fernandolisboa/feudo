import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member, user } from "@/modules/auth/schema";
import type { Database } from "@/platform/db/client";

import { createHouseholdAccountsRepository } from "./repository";
import {
  mergeRepeatedAccounts,
  separateAccounts,
  askAgainAboutAccounts,
} from "./repeated-accounts";
import { bankAccount, bankAccountPerson } from "./schema";
import { deleteConnection, moveAccount, relabelAccount } from "./service";
import {
  accountIn,
  add,
  FIRST,
  inHouseholdOf,
  item,
  OTHER,
  syncAll,
  type Items,
} from "./test/listed-items";
import {
  joinHousehold,
  seedHousehold,
  seedUser,
  withTwoUsers,
  type SeededUser,
  type TwoUsers,
} from "./test/with-two-users";
import type { SharedKind } from "./validation";

const NAME = "Conjunta";
const THIRD = item(4);
const busy = { name: NAME, rows: 4, balance: 500_000 };
const quiet = { ...busy, rows: 0 };
const SINCE = "2026-01-01";

type Home = TwoUsers & {
  household: string;
  ana: SeededUser;
  bia: SeededUser;
  caio: SeededUser;
  duda: SeededUser;
  memberOf: Record<"ana" | "bia" | "caio" | "duda", string>;
};

async function memberId(db: Database, userId: string, householdId: string): Promise<string> {
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, householdId)));
  if (!row) {
    throw new Error("not a member");
  }
  return row.id;
}

// Ana, Bia, Caio and Duda share a household; Bia also has one of her own.
async function withHome(run: (home: Home) => Promise<void>): Promise<void> {
  await withTwoUsers(async (users) => {
    const { db, householdA: household } = users;
    await joinHousehold(db, users.userB.id, household);
    const ana = users.userA;
    const bia = inHouseholdOf(users.userB, household);
    const caio = await seedUser(db, "Caio", household, "member");
    const duda = await seedUser(db, "Duda", household, "member");
    // Duda owns the household, so that Ana can leave it or delete her user.
    await db.transaction(async (tx) => {
      for (const [person, role] of [
        [ana, "member"],
        [duda, "owner"],
      ] as const) {
        await tx.update(member).set({ role }).where(eq(member.userId, person.id));
      }
    });
    await run({
      ...users,
      household,
      ana,
      bia,
      caio,
      duda,
      memberOf: {
        ana: await memberId(db, ana.id, household),
        bia: await memberId(db, bia.id, household),
        caio: await memberId(db, caio.id, household),
        duda: await memberId(db, duda.id, household),
      },
    });
  });
}

async function connect(db: Database, items: Items, person: SeededUser, itemId: string) {
  const outcome = await add(db, items, person, itemId, { confirmation: "leaveOut" });
  if (outcome.status !== "ok") {
    throw new Error(`expected a connection, got ${outcome.status}`);
  }
  return outcome.status;
}

const idOf = async (db: Database, itemId: string) => (await accountIn(db, itemId, NAME)).id;

async function share(
  db: Database,
  owner: SeededUser,
  itemId: string,
  memberIds: string[],
  kind: SharedKind = "joint",
) {
  const accountId = await idOf(db, itemId);
  return (
    await relabelAccount(
      { accountId, label: "shared", sharedSince: SINCE, kind, memberIds },
      owner.session,
      db,
    )
  ).status;
}

const individual = async (db: Database, owner: SeededUser, itemId: string) =>
  (
    await relabelAccount(
      { accountId: await idOf(db, itemId), label: "individual" },
      owner.session,
      db,
    )
  ).status;

const accountsOf = (db: Database, viewer: SeededUser, householdId = viewer.session.householdId) =>
  createHouseholdAccountsRepository({ householdId }, viewer.scope).list(db);

// The kind and people of the one account the household counts.
async function counted(db: Database, viewer: SeededUser, itemId: string) {
  const id = await idOf(db, itemId);
  const account = (await accountsOf(db, viewer)).find((each) => each.id === id);
  return account && { kind: account.kind, people: account.people.map((person) => person.name) };
}

const storedRows = (db: Database) => db.select().from(bankAccountPerson);

const leave = (db: Database, person: SeededUser, householdId: string) =>
  db
    .delete(member)
    .where(and(eq(member.userId, person.id), eq(member.organizationId, householdId)));

describe("who an account belongs to", () => {
  it.each<[SharedKind, ("bia" | "caio" | "duda")[], string[]]>([
    ["joint", [], ["Ana"]],
    ["joint", ["bia"], ["Ana", "Bia"]],
    ["shared", ["bia", "caio"], ["Ana", "Bia", "Caio"]],
    ["shared", ["duda", "caio", "bia"], ["Ana", "Bia", "Caio", "Duda"]],
  ])("a %s account with %j", async (kind, picked, people) => {
    await withHome(async ({ db, ana, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);

      const status = await share(
        db,
        ana,
        FIRST,
        picked.map((name) => memberOf[name]),
        kind,
      );

      expect(status).toBe("ok");
      expect(await counted(db, ana, FIRST)).toEqual({ kind, people });
    });
  });

  it("never stores the owner, even when the owner is sent", async () => {
    await withHome(async ({ db, ana, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);

      await share(db, ana, FIRST, [memberOf.ana, memberOf.bia, memberOf.bia]);

      expect((await storedRows(db)).map((row) => row.memberId)).toEqual([memberOf.bia]);
    });
  });

  it("replaces the people on each save", async () => {
    await withHome(async ({ db, ana, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia, memberOf.caio]);

      await share(db, ana, FIRST, [memberOf.duda], "shared");

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "shared", people: ["Ana", "Duda"] });
    });
  });

  it("clears kind, people and date when relabelled individual", async () => {
    await withHome(async ({ db, ana, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia], "shared");

      expect(await individual(db, ana, FIRST)).toBe("ok");

      expect(await accountIn(db, FIRST, NAME)).toMatchObject({
        label: "individual",
        sharedKind: null,
        sharedSince: null,
      });
      expect(await storedRows(db)).toEqual([]);
      expect(await counted(db, ana, FIRST)).toEqual({ kind: "individual", people: ["Ana"] });
    });
  });

  it("reads a shared label with no kind as joint", async () => {
    await withHome(async ({ db, ana }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await db.update(bankAccount).set({ label: "shared" });

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "joint", people: ["Ana"] });
    });
  });
});

describe("account people isolation (integration)", () => {
  it("refuses a member of household B picked in household A, and writes nothing", async () => {
    await withHome(async ({ db, ana, memberOf, householdB }) => {
      const stranger = await seedUser(db, "Eva", householdB, "member");
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);

      const status = await share(db, ana, FIRST, [
        memberOf.bia,
        await memberId(db, stranger.id, householdB),
      ]);

      expect(status).toBe("not_member");
      expect(await storedRows(db)).toEqual([]);
      expect(await accountIn(db, FIRST, NAME)).toMatchObject({ label: "individual" });
    });
  });

  it("neither reads nor writes household A's people from household B or another member", async () => {
    await withHome(async ({ db, ana, bia, memberOf, householdB, userB }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.caio]);
      const before = await storedRows(db);
      const accountId = await idOf(db, FIRST);
      const fromB = await memberId(db, userB.id, householdB);

      // Bia belongs to both, but only the connection's owner sets it.
      for (const viewer of [userB, bia]) {
        for (const input of [
          { accountId, label: "individual" as const },
          {
            accountId,
            label: "shared" as const,
            sharedSince: SINCE,
            kind: "shared" as const,
            memberIds: viewer === userB ? [fromB] : [],
          },
        ]) {
          expect((await relabelAccount(input, viewer.session, db)).status).toBe("not_found");
        }
      }

      expect(await storedRows(db)).toEqual(before);
      expect(await accountsOf(db, userB, householdB)).toEqual([]);
    });
  });
});

describe("account people as the account and its members change", () => {
  it("drops a member who leaves or is removed", async () => {
    await withHome(async ({ db, ana, caio, household, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia, memberOf.caio]);

      await leave(db, caio, household);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "joint", people: ["Ana", "Bia"] });
      expect((await storedRows(db)).map((row) => row.memberId)).toEqual([memberOf.bia]);
    });
  });

  it("drops a member whose user is deleted", async () => {
    await withHome(async ({ db, ana, caio, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.caio]);

      await db.delete(user).where(eq(user.id, caio.id));

      expect(await storedRows(db)).toEqual([]);
    });
  });

  it("ignores the people while the account is in another household", async () => {
    await withHome(async ({ db, ana, household, memberOf }) => {
      const beach = await seedHousehold(db, "Beach");
      await joinHousehold(db, ana.id, beach, "owner");
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia], "shared");
      const accountId = await idOf(db, FIRST);

      await moveAccount({ accountId, householdId: beach }, ana.session, db);

      expect(await counted(db, inHouseholdOf(ana, beach), FIRST)).toEqual({
        kind: "shared",
        people: ["Ana"],
      });
      expect(await accountsOf(db, ana, household)).toEqual([]);

      await moveAccount({ accountId, householdId: household }, ana.session, db);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "shared", people: ["Ana", "Bia"] });
    });
  });

  it("ignores the people while the account is unassigned", async () => {
    await withHome(async ({ db, ana, bia, household, memberOf }) => {
      await connect(db, { [FIRST]: [busy] }, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia]);
      const accountId = await idOf(db, FIRST);

      await leave(db, ana, household);

      expect(await accountIn(db, FIRST, NAME)).toMatchObject({ householdId: null });
      expect(await accountsOf(db, bia)).toEqual([]);
      expect((await storedRows(db)).map((row) => row.memberId)).toEqual([memberOf.bia]);

      await joinHousehold(db, ana.id, household);
      await moveAccount({ accountId, householdId: household }, ana.session, db);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "joint", people: ["Ana", "Bia"] });
    });
  });
});

// Ana's copy is counted, Bia's is left out as the same account.
async function twoCopies({ db, ana, bia }: Home): Promise<Items> {
  const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
  await connect(db, items, ana, FIRST);
  await connect(db, items, bia, OTHER);
  return items;
}

describe("account people and repeated accounts", () => {
  it("counts the owner of a copy held out, with no row for them", async () => {
    await withHome(async (home) => {
      const { db, ana, memberOf } = home;
      await twoCopies(home);

      await share(db, ana, FIRST, [memberOf.caio]);

      expect(await counted(db, ana, FIRST)).toEqual({
        kind: "joint",
        people: ["Ana", "Bia", "Caio"],
      });
      expect((await storedRows(db)).map((row) => row.memberId)).toEqual([memberOf.caio]);
    });
  });

  it("stays its owner's alone while individual, whatever copy is held out", async () => {
    await withHome(async (home) => {
      await twoCopies(home);

      expect(await counted(home.db, home.ana, FIRST)).toEqual({
        kind: "individual",
        people: ["Ana"],
      });
    });
  });

  it("follows the counted copy there and back", async () => {
    await withHome(async (home) => {
      const { db, ana, memberOf } = home;
      const items = await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio], "shared");

      items[FIRST] = [];
      await syncAll(db, items);

      expect(await counted(db, ana, OTHER)).toEqual({
        kind: "shared",
        people: ["Bia", "Ana", "Caio"],
      });
      expect(await accountIn(db, OTHER, NAME)).toMatchObject({ sharedSince: SINCE });

      items[FIRST] = [busy];
      await syncAll(db, items);

      expect(await counted(db, ana, FIRST)).toEqual({
        kind: "shared",
        people: ["Ana", "Bia", "Caio"],
      });
    });
  });

  it("takes the newer choice over what the returning copy had", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, memberOf } = home;
      const items = await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);
      items[FIRST] = [];
      await syncAll(db, items);
      await share(db, bia, OTHER, [memberOf.duda], "shared");

      items[FIRST] = [busy];
      await syncAll(db, items);

      expect(await counted(db, ana, FIRST)).toEqual({
        kind: "shared",
        people: ["Ana", "Bia", "Duda"],
      });
    });
  });

  it("clears the people of a returning copy when the counted one is individual", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, memberOf } = home;
      const items = await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);
      items[FIRST] = [];
      await syncAll(db, items);
      await individual(db, bia, OTHER);

      items[FIRST] = [busy];
      await syncAll(db, items);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "individual", people: ["Ana"] });
      expect(
        await db
          .select()
          .from(bankAccountPerson)
          .where(eq(bankAccountPerson.accountId, await idOf(db, FIRST))),
      ).toEqual([]);
    });
  });

  it("hands kind and people over when the counted copy's connection is deleted", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, memberOf } = home;
      await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio], "shared");
      const { connectionId } = await accountIn(db, FIRST, NAME);

      expect((await deleteConnection(connectionId, ana.session, db)).status).toBe("ok");

      expect(await counted(db, bia, OTHER)).toEqual({
        kind: "shared",
        people: ["Bia", "Ana", "Caio"],
      });
    });
  });

  it("leaves a departed owner out when their counted copy goes", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, household, memberOf } = home;
      await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);

      await leave(db, ana, household);

      expect(await counted(db, bia, OTHER)).toEqual({ kind: "joint", people: ["Bia", "Caio"] });
    });
  });

  it("hands over when the counted copy's user is deleted", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, memberOf } = home;
      await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);

      await db.delete(user).where(eq(user.id, ana.id));

      expect(await counted(db, bia, OTHER)).toEqual({ kind: "joint", people: ["Bia", "Caio"] });
    });
  });

  it("drops the owner of a deleted copy that was held out, unless picked", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, memberOf } = home;
      await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);
      const { connectionId } = await accountIn(db, OTHER, NAME);

      await deleteConnection(connectionId, bia.session, db);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "joint", people: ["Ana", "Caio"] });
    });
  });

  it("keeps a picked member whose own copy is held out, whatever the next save sends", async () => {
    await withHome(async ({ db, ana, bia, memberOf }) => {
      const items: Items = { [FIRST]: [busy], [OTHER]: [busy] };
      await connect(db, items, ana, FIRST);
      await share(db, ana, FIRST, [memberOf.bia]);
      await connect(db, items, bia, OTHER);

      // The dialog shows Bia's box disabled, so the form no longer sends her.
      await share(db, ana, FIRST, []);
      const { connectionId } = await accountIn(db, OTHER, NAME);
      await deleteConnection(connectionId, bia.session, db);

      expect(await counted(db, ana, FIRST)).toEqual({ kind: "joint", people: ["Ana", "Bia"] });
    });
  });

  it("does not bring back someone unpicked while a returning account was away", async () => {
    await withHome(async (home) => {
      const { db, ana, bia, household, memberOf } = home;
      const beach = await seedHousehold(db, "Beach");
      await joinHousehold(db, ana.id, beach, "owner");
      const items = await twoCopies(home);
      await share(db, ana, FIRST, [memberOf.caio]);
      const accountId = await idOf(db, FIRST);
      await moveAccount({ accountId, householdId: beach }, ana.session, db);
      await share(db, bia, OTHER, [memberOf.duda]);
      items[OTHER] = [];
      await syncAll(db, items);

      await moveAccount({ accountId, householdId: household }, ana.session, db);

      expect(await accountIn(db, FIRST, NAME)).toMatchObject({ householdId: household });
      expect(await counted(db, ana, FIRST)).toEqual({
        kind: "joint",
        people: ["Ana", "Bia", "Duda"],
      });
    });
  });

  it("keeps both sides' people when a member says two counted ones are one", async () => {
    await withHome(async ({ db, ana, bia, memberOf }) => {
      const items: Items = { [FIRST]: [quiet], [THIRD]: [quiet] };
      await connect(db, items, ana, FIRST);
      await connect(db, items, bia, THIRD);
      const pair = { accountId: await idOf(db, THIRD), otherAccountId: await idOf(db, FIRST) };
      await separateAccounts(pair, ana.session, db);
      items[FIRST] = [busy];
      items[THIRD] = [busy];
      await syncAll(db, items);
      await askAgainAboutAccounts(pair, ana.session, db);
      await share(db, ana, FIRST, [memberOf.caio], "shared");
      await share(db, bia, THIRD, [memberOf.duda]);

      expect((await mergeRepeatedAccounts(pair, ana.session, db)).status).toBe("ok");

      const [only] = await accountsOf(db, ana);
      expect(only?.people.map((person) => person.name).sort()).toEqual([
        "Ana",
        "Bia",
        "Caio",
        "Duda",
      ]);
    });
  });
});
