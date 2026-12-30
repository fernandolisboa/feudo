import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";

import type { DataProvider, NormalizedAccount } from "./provider/provider";
import { createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection } from "./schema";
import {
  addConnection,
  connectProvider,
  moveAccount,
  replaceConnectionItem,
  syncAllConnections,
  type SyncDeps,
} from "./service";
import { seedAccount, seedTransaction } from "./test/seed-synced-connection";
import { joinHousehold, withTwoUsers, type SeededUser } from "./test/with-two-users";

import type { Database } from "@/platform/db/client";

const ENCRYPTION_KEY = "integration-test-encryption-key-with-32-chars";

type Listed = { name: string; rows?: number; amounts?: number; balance?: number; type?: string };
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
        heldOut: [{ accountName: "Conta corrente", personName: "Ana" }],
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
        heldOut: [{ accountName: "Conta corrente", personName: "Ana" }],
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
      });
      expect(await move(householdB)).toEqual({ status: "ok" });
      expect(await move(householdA)).toEqual({
        status: "already_in_household",
        personName: "Ana",
      });
    });
  });
});
