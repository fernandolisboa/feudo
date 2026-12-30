import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { organization } from "@/modules/auth/schema";
import { internalTransferMark, transactionCategorization } from "@/modules/ledger/schema";
import { householdScope } from "@/modules/households";
import { reserveMark } from "@/modules/reserve/schema";
import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";

import { CONSENT_SCOPE_VERSION } from "./consent-text";
import {
  ProviderListingTooLongError,
  ProviderUnavailableError,
  type DataProvider,
  type NormalizedAccount,
  type NormalizedTransaction,
} from "./provider/provider";
import { createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection, bankConnectionConsent, bankTransaction } from "./schema";
import { replaceConnectionItem, syncAllConnections, type SyncDeps } from "./service";
import { seedAccount, seedSyncedConnection, seedTransaction } from "./test/seed-synced-connection";
import { withTwoUsers, type TwoUsers } from "./test/with-two-users";

import type { Database } from "@/platform/db/client";

const ENCRYPTION_KEY = "integration-test-encryption-key-with-32-chars";
const OLD_ITEM = "old-item";
const NEW_ITEM = "new-item";
const LAST_SYNC = new Date("2026-09-20T06:00:00.000Z");
const NOW = new Date("2026-09-22T06:00:00.000Z");
const NEXT_DAY = new Date("2026-09-23T06:00:00.000Z");

type Item = {
  accountId: string;
  accounts?: NormalizedAccount[];
  investments?: NormalizedAccount[];
  posted: NormalizedTransaction[];
  tooLongBefore?: string;
  needsReauthorization?: boolean;
  isUpdating?: boolean;
};

type Bank = {
  items: Record<string, Item>;
  looked: string[];
  onListAccounts: ((itemId: string) => Promise<void>) | null;
};

const row = (id: string, accountId: string, date: string, description: string) =>
  seedTransaction({
    providerTransactionId: id,
    providerAccountId: accountId,
    date,
    description,
  });

const oldRows = [
  row("o-before", "old-acc", "2026-07-15", "ANTES"),
  row("o-1", "old-acc", "2026-08-01", "PADARIA"),
  row("o-2", "old-acc", "2026-09-10", "MERCADO"),
  row("o-3", "old-acc", "2026-09-15", "FARMACIA"),
  row("o-gone", "old-acc", "2026-08-20", "SUMIU"),
  row("o-5", "old-acc", "2026-08-10", "LIVRARIA"),
];

const newRows = [
  row("n-1", "new-acc", "2026-08-01", "PADARIA"),
  row("n-2", "new-acc", "2026-09-10", "MERCADO"),
  row("n-3", "new-acc", "2026-09-15", "FARMACIA"),
  row("n-5", "new-acc", "2026-08-10", "LIVRARIA"),
];

function bank(items: Record<string, Item> = {}): Bank {
  return {
    items: {
      [OLD_ITEM]: { accountId: "old-acc", posted: [...oldRows] },
      [NEW_ITEM]: { accountId: "new-acc", posted: [...newRows] },
      ...items,
    },
    looked: [],
    onListAccounts: null,
  };
}

function providerOf(state: Bank): DataProvider {
  const posted = (accountId: string) =>
    Object.values(state.items)
      .flatMap((item) => item.posted)
      .filter((each) => each.providerAccountId === accountId);
  return {
    name: "fake",
    authenticate: () =>
      Promise.resolve({
        status: "ok",
        client: {
          describeConnection: (itemId) => {
            const item = state.items[itemId];
            return Promise.resolve(
              item
                ? {
                    status: "ok",
                    connection: {
                      providerItemId: itemId,
                      institutionName: "MeuPluggy",
                      institutionProviderId: "999",
                      lastUpdatedAt: null,
                      needsReauthorization: item.needsReauthorization ?? false,
                      isUpdating: item.isUpdating ?? false,
                    },
                  }
                : { status: "not_found" },
            );
          },
          listAccounts: async (itemId) => {
            await state.onListAccounts?.(itemId);
            const item = state.items[itemId];
            if (!item) {
              return [];
            }
            return (
              item.accounts ?? [
                seedAccount({ providerAccountId: item.accountId, providerItemId: itemId }),
              ]
            );
          },
          listInvestmentPositions: (itemId) =>
            Promise.resolve(state.items[itemId]?.investments ?? []),
          listTransactionsSince: ({ providerAccountId }, since) => {
            const tooLong = Object.values(state.items).some(
              (item) =>
                item.tooLongBefore !== undefined &&
                since < item.tooLongBefore &&
                item.posted.some((each) => each.providerAccountId === providerAccountId),
            );
            return tooLong
              ? Promise.reject(new ProviderListingTooLongError("/v2/transactions"))
              : Promise.resolve(posted(providerAccountId).filter((each) => each.date >= since));
          },
          listTransactionsCreatedSince: () => Promise.resolve([]),
          findTransactions: ({ providerAccountId }, ids) => {
            state.looked.push(...ids);
            return Promise.resolve(
              posted(providerAccountId).filter((each) => ids.includes(each.providerTransactionId)),
            );
          },
        },
      }),
  };
}

function depsOf(state: Bank): SyncDeps {
  return { provider: providerOf(state), encryptionKey: ENCRYPTION_KEY, notifier: silentNotifier };
}

async function seeded(
  db: Database,
  user: TwoUsers["userA"],
  itemId = OLD_ITEM,
  held: { accounts?: NormalizedAccount[]; transactions?: NormalizedTransaction[] } = {},
): Promise<string> {
  await createSyncUserRepository(user.scope).saveCredential(db, {
    provider: "pluggy",
    ciphertext: encryptSecret(
      JSON.stringify({ clientId: "id", clientSecret: "secret" }),
      ENCRYPTION_KEY,
      PROVIDER_CREDENTIALS_PURPOSE,
      user.scope.userId,
    ),
    validatedAt: NOW,
  });
  const { connectionId } = await seedSyncedConnection(db, user, {
    household: householdScope(user.session),
    itemId,
    institutionName: "Itaú",
    syncedAt: LAST_SYNC,
    accounts: held.accounts ?? [
      seedAccount({ providerAccountId: "old-acc", providerItemId: itemId }),
    ],
    transactions: held.transactions ?? oldRows,
  });
  return connectionId;
}

function replace(
  db: Database,
  state: Bank,
  user: TwoUsers["userA"],
  connectionId: string,
  providerItemId = NEW_ITEM,
) {
  return replaceConnectionItem(
    { connectionId, providerItemId },
    user.session,
    db,
    depsOf(state),
    NOW,
  );
}

async function stored(db: Database, connectionId: string) {
  const [connections, accounts, transactions] = await Promise.all([
    db.select().from(bankConnection).where(eq(bankConnection.id, connectionId)),
    db.select().from(bankAccount).where(eq(bankAccount.connectionId, connectionId)),
    db
      .select({ row: bankTransaction })
      .from(bankTransaction)
      .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
      .where(eq(bankAccount.connectionId, connectionId)),
  ]);
  const [connection] = connections;
  if (!connection) {
    throw new Error("connection missing");
  }
  const rows = transactions.map((each) => each.row);
  return {
    connection,
    accounts,
    rows,
    byProviderId: new Map(rows.map((each) => [each.providerTransactionId, each])),
  };
}

function consentsOf(db: Database) {
  return db
    .select({ id: bankConnectionConsent.id, scopeVersion: bankConnectionConsent.scopeVersion })
    .from(bankConnectionConsent);
}

function sync(db: Database, state: Bank, now: Date) {
  return syncAllConnections(db, depsOf(state), {
    now,
    deadline: new Date(Date.now() + 5 * 60_000),
  });
}

async function syncThenReadWide(db: Database, state: Bank, connectionId: string) {
  expect(await sync(db, state, NEXT_DAY)).toMatchObject({ synced: 1 });
  await db
    .update(bankConnection)
    .set({ wideReadAttemptedAt: null })
    .where(eq(bankConnection.id, connectionId));
  expect(await sync(db, state, NEXT_DAY)).toMatchObject({ synced: 1 });
}

const liveRowsOf = (rows: Awaited<ReturnType<typeof stored>>["rows"]) =>
  rows
    .filter((each) => each.removedAt === null)
    .map((each) => each.providerTransactionId)
    .sort();

const checking = (id: string) => seedAccount({ providerAccountId: id });
const card = (id: string) =>
  seedAccount({ providerAccountId: id, type: "credit_card", name: "Cartão" });

describe("what a replaced item leaves behind", () => {
  it("inserts a row posted later with an earlier day than the card's first one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, OLD_ITEM, {
        accounts: [card("old-card")],
        transactions: [],
      });
      const first = row("c-28", "new-card", "2026-09-21", "LOJA");
      const state = bank({
        [NEW_ITEM]: { accountId: "new-card", accounts: [card("new-card")], posted: [first] },
      });
      expect(await replace(db, state, userA, connectionId)).toMatchObject({ status: "ok" });
      state.items[NEW_ITEM]?.posted.push(row("c-27", "new-card", "2026-09-20", "POSTO"));

      await syncThenReadWide(db, state, connectionId);

      expect(liveRowsOf((await stored(db, connectionId)).rows)).toEqual(["c-27", "c-28"]);
    });
  });

  it("removes a card's single old row when its day is listed with another amount", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const purchase = (id: string, accountId: string, amountCentavos: number) =>
        seedTransaction({
          providerTransactionId: id,
          providerAccountId: accountId,
          date: "2026-09-20",
          description: "HOTEL",
          amountCentavos,
        });
      const connectionId = await seeded(db, userA, OLD_ITEM, {
        accounts: [checking("old-acc"), card("old-card")],
        transactions: [...oldRows, purchase("o-hotel", "old-card", -10_000)],
      });
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          accounts: [checking("new-acc"), card("new-card")],
          posted: [...newRows, purchase("n-hotel", "new-card", -10_150)],
        },
      });
      expect(await replace(db, state, userA, connectionId)).toMatchObject({ status: "ok" });

      await syncThenReadWide(db, state, connectionId);

      const live = liveRowsOf((await stored(db, connectionId)).rows);
      expect(live.filter((id) => id.includes("hotel"))).toEqual(["n-hotel"]);
    });
  });

  it("leaves no gap after a narrowed read of the new item", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const savings = (id: string) =>
        seedAccount({ providerAccountId: id, type: "savings", name: "Poupança" });
      const connectionId = await seeded(db, userA, OLD_ITEM, {
        accounts: [checking("old-acc"), savings("old-save")],
        transactions: [...oldRows, row("o-june", "old-save", "2026-06-10", "JUNHO")],
      });
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          accounts: [checking("new-acc"), savings("new-save")],
          posted: [
            ...newRows,
            row("n-june", "new-save", "2026-06-10", "JUNHO"),
            row("n-july", "new-save", "2026-07-10", "JULHO"),
            row("n-sept", "new-save", "2026-09-10", "SETEMBRO"),
          ],
          tooLongBefore: "2026-08-01",
        },
      });
      expect(await replace(db, state, userA, connectionId)).toMatchObject({ status: "ok" });
      delete state.items[NEW_ITEM]?.tooLongBefore;

      await syncThenReadWide(db, state, connectionId);

      const live = liveRowsOf((await stored(db, connectionId)).rows);
      expect(live.filter((id) => /june|july|sept/.test(id))).toEqual([
        "n-july",
        "n-sept",
        "o-june",
      ]);
    });
  });

  it("does not double same-day same-amount rows whose descriptions were rewritten", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, OLD_ITEM, {
        transactions: [
          ...oldRows,
          row("o-a", "old-acc", "2026-09-12", "AAA"),
          row("o-b", "old-acc", "2026-09-12", "BBB"),
        ],
      });
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          posted: [
            ...newRows,
            row("n-a", "new-acc", "2026-09-12", "CCC"),
            row("n-b", "new-acc", "2026-09-12", "DDD"),
          ],
        },
      });
      expect(await replace(db, state, userA, connectionId)).toMatchObject({ status: "ok" });

      await syncThenReadWide(db, state, connectionId);

      const { rows } = await stored(db, connectionId);
      expect(rows.filter((each) => each.date === "2026-09-12")).toHaveLength(2);
    });
  });

  it("keeps the reserve mark of each of two identical positions whose balances moved", async () => {
    await withTwoUsers(async ({ db, userA, householdA }) => {
      const position = (id: string, balanceCentavos: number) =>
        seedAccount({ providerAccountId: id, type: "investment", name: "CDB", balanceCentavos });
      const connectionId = await seeded(db, userA, OLD_ITEM, {
        accounts: [checking("old-acc"), position("old-small", 100), position("old-big", 900)],
      });
      const before = await stored(db, connectionId);
      const big = before.accounts.find((each) => each.providerAccountId === "old-big");
      await db
        .insert(reserveMark)
        .values({ householdId: householdA, accountId: big?.id ?? "", isReserve: true });
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          accounts: [checking("new-acc")],
          investments: [position("new-big", 910), position("new-small", 110)],
          posted: newRows,
        },
      });
      expect(await replace(db, state, userA, connectionId)).toMatchObject({ status: "ok" });

      await syncThenReadWide(db, state, connectionId);

      const after = await stored(db, connectionId);
      expect(after.accounts).toHaveLength(3);
      expect(after.accounts.find((each) => each.id === big?.id)).toMatchObject({
        providerAccountId: "new-big",
        closedAt: null,
      });
      expect(await db.select({ id: reserveMark.accountId }).from(reserveMark)).toEqual([
        { id: big?.id },
      ]);
    });
  });
});

describe("going back to an earlier item", () => {
  it("gives the live row the id a removed one held, keeping what was chosen on it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      const state = bank();
      await replace(db, state, userA, connectionId);
      state.items[NEW_ITEM]?.posted.push(row("n-gone", "new-acc", "2026-08-20", "SUMIU"));
      await db
        .update(bankConnection)
        .set({ wideReadAttemptedAt: null })
        .where(eq(bankConnection.id, connectionId));
      await sync(db, state, NEXT_DAY);
      const chosen = (await stored(db, connectionId)).byProviderId.get("n-gone")?.id ?? "";
      await db
        .insert(transactionCategorization)
        .values({ transactionId: chosen, productSubcategoryId: "housing.rent" });

      expect(await replace(db, state, userA, connectionId, OLD_ITEM)).toMatchObject({
        status: "ok",
      });

      const after = await stored(db, connectionId);
      const gone = after.rows.filter((each) => each.description === "SUMIU");
      expect(gone.filter((each) => each.removedAt === null)).toEqual([
        expect.objectContaining({ id: chosen, providerTransactionId: "o-gone" }),
      ]);
      expect(
        gone.filter((each) => each.removedAt !== null).map((each) => each.providerTransactionId),
      ).toEqual([`replaced:${gone.find((each) => each.removedAt !== null)?.id ?? ""}`]);
      expect(
        await db
          .select({ id: transactionCategorization.transactionId })
          .from(transactionCategorization),
      ).toEqual([{ id: chosen }]);
    });
  });
});

describe("the default household's name", () => {
  it("is listed with the connection, only while accounts would still land there", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await seeded(db, userA);
      const repository = createSyncUserRepository(userA.scope);

      expect(await repository.listConnections(db)).toMatchObject([
        { defaultHouseholdName: "Household A", accountsCount: 1 },
      ]);
      expect(await createSyncUserRepository(userB.scope).listConnections(db)).toEqual([]);

      await db
        .update(organization)
        .set({ deletionRequestedAt: NOW })
        .where(eq(organization.id, householdA));

      expect(await repository.listConnections(db)).toMatchObject([
        { defaultHouseholdName: null, accountsCount: 1 },
      ]);
    });
  });
});

describe("replaceConnectionItem", () => {
  it("keeps every row, its category and mark, the label and the household under the new ids", async () => {
    await withTwoUsers(async ({ db, userA, householdA }) => {
      const connectionId = await seeded(db, userA);
      await db
        .update(bankAccount)
        .set({ label: "shared", sharedSince: "2026-01-01" })
        .where(eq(bankAccount.connectionId, connectionId));
      const before = await stored(db, connectionId);
      const marked = before.byProviderId.get("o-2")?.id ?? "";
      await db
        .insert(transactionCategorization)
        .values({ transactionId: marked, productSubcategoryId: "housing.rent" });
      await db
        .insert(internalTransferMark)
        .values({ transactionId: marked, isInternalTransfer: false });

      expect(await replace(db, bank(), userA, connectionId)).toMatchObject({ status: "ok" });

      const after = await stored(db, connectionId);
      expect(after.connection.consentId).not.toBe(before.connection.consentId);
      expect(await consentsOf(db)).toEqual([
        { id: after.connection.consentId, scopeVersion: CONSENT_SCOPE_VERSION },
      ]);
      expect(after.connection).toMatchObject({
        providerItemId: NEW_ITEM,
        institutionProviderId: "999",
        institutionName: "Itaú",
        itemReplacedAt: NOW,
        wideReadAttemptedAt: NOW,
        lastSyncError: null,
      });
      expect(after.accounts).toEqual([
        expect.objectContaining({
          id: before.accounts[0]?.id,
          providerAccountId: "new-acc",
          householdId: householdA,
          label: "shared",
          sharedSince: "2026-01-01",
          reconcileFrom: "2026-07-16",
          closedAt: null,
        }),
      ]);
      expect(after.rows).toHaveLength(oldRows.length);
      for (const [oldId, newId] of [
        ["o-1", "n-1"],
        ["o-2", "n-2"],
        ["o-3", "n-3"],
      ] as const) {
        expect(after.byProviderId.get(newId)?.id).toBe(before.byProviderId.get(oldId)?.id);
      }
      expect(after.byProviderId.get("o-before")?.removedAt).toBeNull();
      expect(after.byProviderId.get("o-gone")?.removedAt).toEqual(NOW);
      expect(
        await db
          .select({ id: transactionCategorization.transactionId })
          .from(transactionCategorization),
      ).toEqual([{ id: marked }]);
      expect(
        await db.select({ id: internalTransferMark.transactionId }).from(internalTransferMark),
      ).toEqual([{ id: marked }]);
    });
  });

  it("then syncs the new item and leaves the old item's rows alone, even in a wide read", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      await replace(db, bank(), userA, connectionId);
      await db
        .update(bankConnection)
        .set({ wideReadAttemptedAt: null })
        .where(eq(bankConnection.id, connectionId));
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          posted: [
            ...newRows,
            row("n-late", "new-acc", "2026-07-15", "ANTES"),
            row("n-4", "new-acc", "2026-09-22", "PADARIA"),
          ],
        },
      });

      expect(await sync(db, state, NEXT_DAY)).toMatchObject({ synced: 1 });

      const after = await stored(db, connectionId);
      expect(after.byProviderId.get("n-4")?.removedAt).toBeNull();
      expect(after.byProviderId.get("o-before")?.removedAt).toBeNull();
      expect(after.byProviderId.has("n-late")).toBe(false);
      expect(state.looked).toEqual([]);
    });
  });

  it("refuses another bank's item and changes nothing", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      const before = await stored(db, connectionId);
      const state = bank({
        [NEW_ITEM]: {
          accountId: "other-acc",
          posted: [
            row("x-1", "other-acc", "2026-08-02", "OUTRO"),
            row("x-2", "other-acc", "2026-09-11", "BANCO"),
          ],
        },
      });

      expect(await replace(db, state, userA, connectionId)).toEqual({
        status: "different_accounts",
      });

      expect(await stored(db, connectionId)).toEqual(before);
      expect(await consentsOf(db)).toEqual([
        { id: before.connection.consentId, scopeVersion: "v" },
      ]);
    });
  });

  it("keeps the old item and its consent when the swap fails halfway", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      const before = await stored(db, connectionId);
      // Postgres refuses a NUL byte, after the new item and consent are recorded.
      const state = bank({
        [NEW_ITEM]: {
          accountId: "new-acc",
          posted: [...newRows, row("n-nul", "new-acc", "2026-09-21", "NUL \u0000")],
        },
      });

      expect(await replace(db, state, userA, connectionId)).toEqual({ status: "failed" });

      expect(await stored(db, connectionId)).toEqual(before);
      expect(await consentsOf(db)).toEqual([
        { id: before.connection.consentId, scopeVersion: "v" },
      ]);
    });
  });

  it("leaves no consent behind when the item is replaced while the connection is deleted", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      const replacedFirst: Database["transaction"] = async (run, config) => {
        await replace(db, bank(), userA, connectionId);
        return db.transaction(run, config);
      };
      const racing = Object.assign(Object.create(db) as Database, { transaction: replacedFirst });

      expect(
        await createSyncUserRepository(userA.scope).deleteConnection(racing, connectionId),
      ).toBe(true);

      expect(await consentsOf(db)).toEqual([]);
    });
  });

  it("does not find another user's connection, and leaves it untouched", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const connectionId = await seeded(db, userA);
      const before = await stored(db, connectionId);

      expect(await replace(db, bank(), userB, connectionId)).toEqual({ status: "not_found" });

      expect(await stored(db, connectionId)).toEqual(before);
    });
  });

  it("says which connection already has an item, this one's own included", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      await seeded(db, userA, "second-item");

      expect(await replace(db, bank(), userA, connectionId, OLD_ITEM)).toEqual({
        status: "current_item",
      });
      expect(await replace(db, bank(), userA, connectionId, "second-item")).toEqual({
        status: "already_connected",
        institutionName: "Itaú",
      });
    });
  });

  it.each([
    ["item_not_found", undefined],
    ["reauthorization_required", { needsReauthorization: true }],
    ["still_loading", { isUpdating: true }],
  ])("answers %s and keeps the old item", async (status, flags) => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      const state = bank(
        flags ? { [NEW_ITEM]: { accountId: "new-acc", posted: newRows, ...flags } } : {},
      );
      const itemId = flags ? NEW_ITEM : "unknown-item";

      expect(await replace(db, state, userA, connectionId, itemId)).toEqual({ status });

      expect((await stored(db, connectionId)).connection.providerItemId).toBe(OLD_ITEM);
    });
  });

  it.each([
    ["reads the old item", null],
    ["fails reading the old item", new ProviderUnavailableError("down", 502)],
  ])(
    "leaves a connection replaced while a sync %s as the replacement left it",
    async (_label, failure) => {
      await withTwoUsers(async ({ db, userA }) => {
        const connectionId = await seeded(db, userA);
        const state = bank();
        state.onListAccounts = async (itemId) => {
          if (itemId !== OLD_ITEM) {
            return;
          }
          await replace(db, state, userA, connectionId);
          if (failure) {
            throw failure;
          }
        };

        expect(await sync(db, state, NOW)).toEqual({
          ok: true,
          synced: 0,
          failed: 0,
          gone: 1,
          unreached: 0,
        });

        const after = await stored(db, connectionId);
        expect(after.connection).toMatchObject({
          providerItemId: NEW_ITEM,
          lastSyncError: null,
          consecutiveSyncFailures: 0,
        });
        expect(after.accounts.map((each) => each.providerAccountId)).toEqual(["new-acc"]);
        expect(after.rows).toHaveLength(oldRows.length);
      });
    },
  );
});
