import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { member } from "@/modules/auth/schema";
import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";

import type { DataProvider, NormalizedAccount } from "./provider/provider";
import { createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection } from "./schema";
import {
  addConnection,
  connectProvider,
  deleteConnection,
  moveAccount,
  replaceConnectionItem,
  syncAllConnections,
  type SyncDeps,
} from "./service";
import { seedAccount, seedTransaction } from "./test/seed-synced-connection";
import { joinHousehold, seedHousehold, withTwoUsers, type SeededUser } from "./test/with-two-users";

import type { Database } from "@/platform/db/client";

const ENCRYPTION_KEY = "integration-test-encryption-key-with-32-chars";

type Listed = {
  name: string;
  rows?: number;
  amounts?: number;
  balance?: number;
  type?: string;
  dueDate?: string;
};
type Items = Record<string, Listed[]>;

const item = (digit: number) => `00000000-0000-4000-8000-${String(digit).padStart(12, "0")}`;
const FIRST = item(1);
const REMADE = item(2);
const OTHER = item(3);

const today = new Date();
const daysAgo = (days: number) =>
  new Date(today.getTime() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const accountIdOf = (itemId: string, listed: Listed) => `${itemId}:${listed.name}`;

function accountsOf(itemId: string, listed: Listed[]): NormalizedAccount[] {
  return listed.map((each) =>
    seedAccount({
      providerItemId: itemId,
      providerAccountId: accountIdOf(itemId, each),
      name: each.name,
      type: each.type === "investment" ? "investment" : "checking",
      balanceCentavos: each.balance ?? 0,
      dueDate: each.dueDate ?? null,
    }),
  );
}

function rowsOf(itemId: string, listed: Listed) {
  return Array.from({ length: listed.rows ?? 0 }, (_, index) =>
    seedTransaction({
      providerAccountId: accountIdOf(itemId, listed),
      providerTransactionId: `${accountIdOf(itemId, listed)}:${String(index)}`,
      date: daysAgo(10 - index),
      amountCentavos: -((listed.amounts ?? 100) + index),
      description: `COMPRA ${String(index)}`,
    }),
  );
}

function providerOf(items: Items, updating: ReadonlySet<string>): DataProvider {
  const rows = () =>
    Object.entries(items).flatMap(([itemId, listed]) =>
      listed.flatMap((each) => rowsOf(itemId, each)),
    );
  return {
    name: "fake",
    authenticate: () =>
      Promise.resolve({
        status: "ok",
        client: {
          describeConnection: (itemId) =>
            Promise.resolve(
              items[itemId]
                ? {
                    status: "ok",
                    connection: {
                      providerItemId: itemId,
                      institutionName: "MeuPluggy",
                      institutionProviderId: "999",
                      lastUpdatedAt: null,
                      needsReauthorization: false,
                      isUpdating: updating.has(itemId),
                    },
                  }
                : { status: "not_found" },
            ),
          listAccounts: (itemId) =>
            Promise.resolve(accountsOf(itemId, items[itemId] ?? []).filter(isLedger)),
          listInvestmentPositions: (itemId) =>
            Promise.resolve(accountsOf(itemId, items[itemId] ?? []).filter((a) => !isLedger(a))),
          listTransactionsSince: ({ providerAccountId }, since) =>
            Promise.resolve(
              rows().filter(
                (row) => row.providerAccountId === providerAccountId && row.date >= since,
              ),
            ),
          listTransactionsCreatedSince: () => Promise.resolve([]),
          findTransactions: () => Promise.resolve([]),
        },
      }),
  };
}

const isLedger = (account: NormalizedAccount) => account.type !== "investment";

const depsOf = (items: Items, updating: ReadonlySet<string> = new Set()): SyncDeps => ({
  provider: providerOf(items, updating),
  encryptionKey: ENCRYPTION_KEY,
  notifier: silentNotifier,
});

async function saveCredentials(db: Database, user: SeededUser) {
  await createSyncUserRepository(user.scope).saveCredential(db, {
    provider: "pluggy",
    ciphertext: encryptSecret(
      JSON.stringify({ clientId: "id", clientSecret: "secret" }),
      ENCRYPTION_KEY,
      PROVIDER_CREDENTIALS_PURPOSE,
      user.id,
    ),
    validatedAt: today,
  });
}

async function add(
  db: Database,
  items: Items,
  user: SeededUser,
  providerItemId: string,
  extra: { institutionName?: string; confirmedSeparate?: true } = {},
) {
  await saveCredentials(db, user);
  return addConnection({ providerItemId, ...extra }, user.session, db, depsOf(items));
}

const inHouseholdOf = (user: SeededUser, householdId: string): SeededUser => ({
  ...user,
  session: { ...user.session, householdId },
});

async function householdsByAccount(db: Database): Promise<Record<string, string | null>> {
  const rows = await db.select().from(bankAccount);
  return Object.fromEntries(rows.map((row) => [row.providerAccountId, row.householdId]));
}

async function accountIn(db: Database, itemId: string, name: string) {
  const [row] = await db
    .select()
    .from(bankAccount)
    .where(eq(bankAccount.providerAccountId, `${itemId}:${name}`));
  if (!row) {
    throw new Error(`no account ${name}`);
  }
  return row;
}

const syncAll = (db: Database, items: Items) =>
  syncAllConnections(db, depsOf(items), { deadline: new Date(Date.now() + 120_000) });

// Both submits pass the first look for the Item ID before either writes.
function submittedTogether(deps: SyncDeps): SyncDeps {
  const both = Promise.withResolvers<undefined>();
  let arrived = 0;
  return {
    ...deps,
    provider: {
      ...deps.provider,
      authenticate: async (credentials, options) => {
        const session = await deps.provider.authenticate(credentials, options);
        if (session.status !== "ok") {
          return session;
        }
        const { client } = session;
        return {
          status: "ok",
          client: {
            ...client,
            describeConnection: async (itemId) => {
              arrived += 1;
              if (arrived === 2) {
                both.resolve(undefined);
              }
              await both.promise;
              return client.describeConnection(itemId);
            },
          },
        };
      },
    },
  };
}

async function waitForBlocked(db: Database, sessions: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const { rows } = await db.execute(sql`select count(*)::int as total from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`);
      expect(rows[0]?.total).toBe(sessions);
    },
    { timeout: 4000, interval: 50 },
  );
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function whileHolding<T>(
  db: Database,
  take: (tx: Transaction) => Promise<unknown>,
  run: (release: () => void) => Promise<T>,
): Promise<T> {
  const taken = Promise.withResolvers<undefined>();
  const released = Promise.withResolvers<undefined>();
  const release = () => {
    released.resolve(undefined);
  };
  const holder = db.transaction(async (tx) => {
    await take(tx);
    taken.resolve(undefined);
    await released.promise;
  });
  try {
    await Promise.race([taken.promise, holder]);
    return await run(release);
  } finally {
    release();
    await holder;
  }
}

const lockHousehold = (householdId: string) => (tx: Transaction) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`household-accounts:${householdId}`}, 0))`,
  );

const connectionCount = async (db: Database) => (await db.select().from(bankConnection)).length;

const checking = { name: "Conta corrente", rows: 4 };

describe("adding a connection with accounts the user already has", () => {
  const items: Items = { [FIRST]: [checking], [REMADE]: [checking] };

  it("refuses a remade connection by its transactions, confirmed or not", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await add(db, items, userA, FIRST, { institutionName: "Itaú" });

      for (const extra of [{}, { confirmedSeparate: true as const }]) {
        expect(await add(db, items, userA, REMADE, extra)).toEqual({
          status: "same_connection",
          institutionName: "Itaú",
        });
      }
      expect(await connectionCount(db)).toBe(1);
    });
  });

  it("asks before adding accounts that only look alike, and adds them when confirmed", async () => {
    const alike = { name: "Conta corrente", balance: 500 };
    const items: Items = { [FIRST]: [alike], [REMADE]: [alike] };

    await withTwoUsers(async ({ db, userA }) => {
      await add(db, items, userA, FIRST, { institutionName: "Itaú" });

      expect(await add(db, items, userA, REMADE)).toEqual({
        status: "similar_connection",
        institutionName: "Itaú",
      });
      expect(await connectionCount(db)).toBe(1);
      expect((await add(db, items, userA, REMADE, { confirmedSeparate: true })).status).toBe("ok");
    });
  });

  it("lets only one of two concurrent submits of the same accounts through", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const outcomes = await Promise.all([
        add(db, items, userA, FIRST),
        add(db, items, userA, REMADE),
      ]);

      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["ok", "same_connection"]);
    });
  });

  it("says an Item ID submitted twice at once is already connected", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await saveCredentials(db, userA);
      const deps = submittedTogether(depsOf(items));
      const input = { providerItemId: FIRST, institutionName: "Itaú" };

      const outcomes = await Promise.all([
        addConnection(input, userA.session, db, deps),
        addConnection(input, userA.session, db, deps),
      ]);

      expect(outcomes).toContainEqual({ status: "already_connected", institutionName: "Itaú" });
      expect(outcomes).toContainEqual(expect.objectContaining({ status: "ok" }));
      expect(await connectionCount(db)).toBe(1);
    });
  });

  it("ends the wizard with the credentials saved when it is submitted twice at once", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const consentId = await createSyncUserRepository(userA.scope).createConsent(db, {
        scopeVersion: "v",
        scopeText: "t",
      });
      const deps = submittedTogether(depsOf(items));
      const input = {
        clientId: "id",
        clientSecret: "secret",
        consentId,
        providerItemId: FIRST,
        institutionName: "Itaú",
      };

      const outcomes = await Promise.all([
        connectProvider(input, userA.session, db, deps),
        connectProvider(input, userA.session, db, deps),
      ]);

      expect(outcomes).toContainEqual({ status: "credentials_saved", institutionName: "Itaú" });
      expect(outcomes).toContainEqual(expect.objectContaining({ status: "ok" }));
      expect(await connectionCount(db)).toBe(1);
    });
  });

  it("tells the wizard the credentials were saved when the Item ID is already here", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await add(db, items, userA, FIRST, { institutionName: "Itaú" });
      const repository = createSyncUserRepository(userA.scope);
      await repository.deleteCredential(db);
      const consentId = await repository.createConsent(db, { scopeVersion: "v", scopeText: "t" });

      const outcome = await connectProvider(
        { clientId: "id", clientSecret: "secret", consentId, providerItemId: FIRST },
        userA.session,
        db,
        depsOf(items),
      );

      expect(outcome).toEqual({ status: "credentials_saved", institutionName: "Itaú" });
      expect(await repository.getCredential(db)).toBeDefined();
    });
  });
});

describe("adding an item Meu Pluggy is still reading", () => {
  const items: Items = { [FIRST]: [checking] };
  const updating = new Set([FIRST]);

  const stored = async (db: Database) => ({
    connections: await connectionCount(db),
    accounts: (await db.select().from(bankAccount)).length,
  });
  const nothing = { connections: 0, accounts: 0 };

  it("is refused by the dialog and stores nothing, until the item is read", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await saveCredentials(db, userA);
      const input = { providerItemId: FIRST };

      expect(await addConnection(input, userA.session, db, depsOf(items, updating))).toEqual({
        status: "still_loading",
      });
      expect(await stored(db)).toEqual(nothing);

      expect((await addConnection(input, userA.session, db, depsOf(items))).status).toBe("ok");
      expect(await stored(db)).toEqual({ connections: 1, accounts: 1 });
    });
  });

  it("is refused by the wizard with the credentials saved, and the same consent retries", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const repository = createSyncUserRepository(userA.scope);
      const consentId = await repository.createConsent(db, {
        scopeVersion: "v",
        scopeText: "text",
      });
      const input = { consentId, clientId: "id", clientSecret: "secret", providerItemId: FIRST };

      expect(await connectProvider(input, userA.session, db, depsOf(items, updating))).toEqual({
        status: "still_loading",
        credentialsSaved: true,
      });
      expect(await stored(db)).toEqual(nothing);
      expect(await repository.getCredential(db)).toBeDefined();

      expect((await connectProvider(input, userA.session, db, depsOf(items))).status).toBe("ok");
      expect(await stored(db)).toEqual({ connections: 1, accounts: 1 });
    });
  });
});

describe("an account another member already brought to the household", () => {
  const card = { name: "Cartão", rows: 4, amounts: 900 };
  const items: Items = { [FIRST]: [checking], [OTHER]: [checking, card] };

  it("lands without a household and is named with whose connection has it", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      await add(db, items, userA, FIRST);

      const outcome = await add(db, items, inHouseholdOf(userB, householdA), OTHER);

      expect(outcome).toMatchObject({
        status: "ok",
        heldOut: [{ accountName: "Conta corrente", personName: "Ana", holderClosed: false }],
      });
      expect(await householdsByAccount(db)).toEqual({
        [`${FIRST}:Conta corrente`]: householdA,
        [`${OTHER}:Conta corrente`]: null,
        [`${OTHER}:Cartão`]: householdA,
      });
    });
  });

  it("is not looked for in another household", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdB }) => {
      await add(db, items, userB, FIRST);

      const outcome = await add(db, items, userA, OTHER);

      expect(outcome).toMatchObject({ status: "ok", heldOut: [] });
      expect((await householdsByAccount(db))[`${FIRST}:Conta corrente`]).toBe(householdB);
      expect(Object.values(await householdsByAccount(db))).not.toContain(null);
    });
  });

  it("is kept out by the daily sync when new to a connection, never once held", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      const live: Items = { [FIRST]: [checking], [OTHER]: [card] };
      await add(db, live, userA, FIRST);
      await add(db, live, inHouseholdOf(userB, householdA), OTHER);
      live[OTHER] = [card, checking];

      await syncAllConnections(db, depsOf(live), { deadline: new Date(Date.now() + 120_000) });
      await syncAllConnections(db, depsOf(live), { deadline: new Date(Date.now() + 120_000) });

      expect(await householdsByAccount(db)).toEqual({
        [`${FIRST}:Conta corrente`]: householdA,
        [`${OTHER}:Cartão`]: householdA,
        [`${OTHER}:Conta corrente`]: null,
      });
    });
  });

  it("is kept out when a swapped Item ID brings it, and the counts say what changed", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      const cdb = { name: "CDB", type: "investment", balance: 100 };
      const swapped: Items = {
        [FIRST]: [checking],
        [OTHER]: [card, cdb],
        [REMADE]: [card, checking],
      };
      await add(db, swapped, userA, FIRST);
      const added = await add(db, swapped, inHouseholdOf(userB, householdA), OTHER);
      if (added.status !== "ok") {
        throw new Error("expected the connection");
      }

      const outcome = await replaceConnectionItem(
        { connectionId: added.connectionId, providerItemId: REMADE },
        userB.session,
        db,
        depsOf(swapped),
      );

      expect(outcome).toEqual({
        status: "ok",
        closed: { accounts: 0, investments: 1 },
        arrived: { accounts: 1, investments: 0 },
        heldOut: [{ accountName: "Conta corrente", personName: "Ana", holderClosed: false }],
        lookAlikes: [],
      });
      expect((await householdsByAccount(db))[`${REMADE}:Conta corrente`]).toBeNull();
    });
  });

  it("cannot be moved into the household that already has it", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA, householdB }) => {
      await joinHousehold(db, userB.id, householdA);
      await add(db, items, userA, FIRST);
      await add(db, items, inHouseholdOf(userB, householdA), OTHER);
      const [held] = await db
        .select()
        .from(bankAccount)
        .where(eq(bankAccount.providerAccountId, `${OTHER}:Conta corrente`));
      const move = (householdId: string) =>
        moveAccount({ accountId: held?.id ?? "", householdId }, userB.session, db);

      expect(await move(householdA)).toEqual({
        status: "already_in_household",
        personName: "Ana",
        holderClosed: false,
      });
      expect(await move(householdB)).toEqual({ status: "ok" });
      expect(await move(householdA)).toEqual({
        status: "already_in_household",
        personName: "Ana",
        holderClosed: false,
      });
    });
  });

  it("stays out while the household's copy is closed, and enters once that one is deleted", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      const live: Items = { [FIRST]: [checking], [OTHER]: [checking] };
      const first = await add(db, live, userA, FIRST);
      if (first.status !== "ok") {
        throw new Error("expected the connection");
      }
      live[FIRST] = [];
      await syncAll(db, live);

      expect(await add(db, live, inHouseholdOf(userB, householdA), OTHER)).toMatchObject({
        status: "ok",
        heldOut: [{ accountName: "Conta corrente", personName: "Ana", holderClosed: true }],
      });
      const { id: accountId } = await accountIn(db, OTHER, "Conta corrente");
      const move = () => moveAccount({ accountId, householdId: householdA }, userB.session, db);
      expect(await move()).toEqual({
        status: "already_in_household",
        personName: "Ana",
        holderClosed: true,
      });

      await deleteConnection(first.connectionId, userA.session, db);

      expect(await move()).toEqual({ status: "ok" });
    });
  });
});

describe("an account that only looks like one another member connected", () => {
  const joint = { name: "Conjunta", balance: 700 };
  const items: Items = { [FIRST]: [joint], [OTHER]: [joint, { name: "Outra", balance: 9 }] };

  it("enters the household and is named with who connected the other one", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      await add(db, items, userA, FIRST);

      expect(await add(db, items, inHouseholdOf(userB, householdA), OTHER)).toMatchObject({
        status: "ok",
        heldOut: [],
        lookAlikes: [{ accountName: "Conjunta", personName: "Ana" }],
      });
      expect((await accountIn(db, OTHER, "Conjunta")).householdId).toBe(householdA);
    });
  });

  it("is named for a joint CDB, by its dates", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      const cdb = { name: "CDB", type: "investment", dueDate: "2030-01-10" };
      const items: Items = {
        [FIRST]: [{ ...cdb, balance: 100 }],
        [OTHER]: [{ ...cdb, balance: 101 }],
      };
      await add(db, items, userA, FIRST);

      expect(await add(db, items, inHouseholdOf(userB, householdA), OTHER)).toMatchObject({
        lookAlikes: [{ accountName: "CDB", personName: "Ana" }],
      });
    });
  });

  it("is named when a swapped Item ID brings it", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await joinHousehold(db, userB.id, householdA);
      const swapped: Items = {
        [FIRST]: [joint],
        [OTHER]: [checking],
        [REMADE]: [checking, joint],
      };
      await add(db, swapped, userA, FIRST);
      const added = await add(db, swapped, inHouseholdOf(userB, householdA), OTHER);
      if (added.status !== "ok") {
        throw new Error("expected the connection");
      }

      expect(
        await replaceConnectionItem(
          { connectionId: added.connectionId, providerItemId: REMADE },
          userB.session,
          db,
          depsOf(swapped),
        ),
      ).toMatchObject({
        status: "ok",
        heldOut: [],
        lookAlikes: [{ accountName: "Conjunta", personName: "Ana" }],
      });
    });
  });

  it("is not named for the user's own other connection, which they confirmed as separate", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const items: Items = { [FIRST]: [joint], [OTHER]: [joint] };
      await add(db, items, userA, FIRST);

      expect(await add(db, items, userA, OTHER, { confirmedSeparate: true })).toMatchObject({
        status: "ok",
        lookAlikes: [],
      });
    });
  });

  it("is not looked for in another household", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await add(db, items, userB, FIRST);

      expect(await add(db, items, userA, OTHER)).toMatchObject({ status: "ok", lookAlikes: [] });
    });
  });
});

describe("a household locked for too long", () => {
  it("fails adding, swapping, moving and syncing with nothing half written", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA, householdB }) => {
      await joinHousehold(db, userA.id, householdB);
      await joinHousehold(db, userB.id, householdA);
      const card = { name: "Cartão", rows: 4, amounts: 900 };
      const swapping = item(4);
      const syncing = item(5);
      const moving = item(6);
      const live: Items = {
        [FIRST]: [checking],
        [REMADE]: [checking, card],
        [OTHER]: [card],
        [swapping]: [checking],
        [syncing]: [{ name: "Diária", rows: 4, amounts: 5000 }],
        [moving]: [{ name: "Outra", rows: 4, amounts: 7000 }],
      };
      const swap = await add(db, live, userA, FIRST);
      await add(db, live, inHouseholdOf(userB, householdA), syncing);
      await add(db, live, userB, moving);
      if (swap.status !== "ok") {
        throw new Error("expected the connection");
      }
      const { id: accountId } = await accountIn(db, moving, "Outra");
      const syncedBefore = await db.select().from(bankConnection);
      live[syncing] = [...(live[syncing] ?? []), card];
      const snapshot = async () => ({
        accounts: await db.select().from(bankAccount).orderBy(bankAccount.id),
        items: (await db.select().from(bankConnection)).map((row) => row.providerItemId).sort(),
      });
      const before = await snapshot();

      const outcomes = await whileHolding(db, lockHousehold(householdA), () =>
        Promise.all([
          add(db, live, inHouseholdOf(userB, householdA), OTHER),
          replaceConnectionItem(
            { connectionId: swap.connectionId, providerItemId: REMADE },
            userA.session,
            db,
            depsOf(live),
          ),
          moveAccount({ accountId, householdId: householdA }, userB.session, db),
        ]),
      );
      expect(outcomes).toEqual([{ status: "failed" }, { status: "failed" }, { status: "failed" }]);
      expect(await snapshot()).toEqual(before);

      const run = await whileHolding(db, lockHousehold(householdA), () =>
        syncAll(db, { [syncing]: live[syncing] ?? [] }),
      );
      expect(run).toMatchObject({ synced: 0, failed: 3 });
      const [synced] = await db
        .select()
        .from(bankConnection)
        .where(eq(bankConnection.providerItemId, syncing));
      expect(synced?.lastSyncError).toBe("failed");
      expect(synced?.lastSyncedAt).toEqual(
        syncedBefore.find((row) => row.providerItemId === syncing)?.lastSyncedAt,
      );
      expect(await snapshot()).toEqual(before);
    });
  });
});

describe("moving an account while its household changes", () => {
  const items: Items = { [FIRST]: [checking] };
  const leave = (db: Database, user: SeededUser, householdId: string) =>
    db
      .delete(member)
      .where(and(eq(member.userId, user.id), eq(member.organizationId, householdId)));

  it("makes a departure from the source household wait instead of deadlocking", async () => {
    await withTwoUsers(async ({ db, userA, householdA, householdB }) => {
      await joinHousehold(db, userA.id, householdB);
      await add(db, items, userA, FIRST);
      const { id: accountId } = await accountIn(db, FIRST, "Conta corrente");

      const [moved] = await whileHolding(db, lockHousehold(householdB), async (release) => {
        const move = moveAccount({ accountId, householdId: householdB }, userA.session, db);
        await waitForBlocked(db, 1);
        const departure = leave(db, userA, householdA).execute();
        await waitForBlocked(db, 2);
        release();
        return Promise.all([move, departure]);
      });

      expect(moved).toEqual({ status: "ok" });
      expect((await accountIn(db, FIRST, "Conta corrente")).householdId).toBe(householdB);
      const [connection] = await db.select().from(bankConnection);
      expect(connection?.defaultHouseholdId).toBe(householdB);
    });
  });

  it("fails when another move took the account to a third household meanwhile", async () => {
    await withTwoUsers(async ({ db, userA, householdB }) => {
      await joinHousehold(db, userA.id, householdB);
      const third = await seedHousehold(db, "Household C");
      await joinHousehold(db, userA.id, third, "owner");
      await add(db, items, userA, FIRST);
      const { id: accountId } = await accountIn(db, FIRST, "Conta corrente");

      const outcome = await whileHolding(
        db,
        async (tx) => {
          await tx.update(bankConnection).set({ defaultHouseholdId: third });
          await tx.update(bankAccount).set({ householdId: third });
        },
        async (release) => {
          const move = moveAccount({ accountId, householdId: householdB }, userA.session, db);
          await waitForBlocked(db, 1);
          release();
          return move;
        },
      );

      expect(outcome).toEqual({ status: "failed" });
      expect((await accountIn(db, FIRST, "Conta corrente")).householdId).toBe(third);
    });
  });
});
