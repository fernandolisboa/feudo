import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { internalTransferMark, transactionCategorization } from "@/modules/ledger/schema";
import { householdScope } from "@/modules/households";
import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";

import {
  ProviderUnavailableError,
  type DataProvider,
  type NormalizedTransaction,
} from "./provider/provider";
import { createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection, bankTransaction } from "./schema";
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
  posted: NormalizedTransaction[];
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
      [OLD_ITEM]: { accountId: "old-acc", posted: oldRows },
      [NEW_ITEM]: { accountId: "new-acc", posted: newRows },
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
            return item
              ? [seedAccount({ providerAccountId: item.accountId, providerItemId: itemId })]
              : [];
          },
          listInvestmentPositions: () => Promise.resolve([]),
          listTransactionsSince: ({ providerAccountId }, since) =>
            Promise.resolve(posted(providerAccountId).filter((each) => each.date >= since)),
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

async function seeded(db: Database, user: TwoUsers["userA"], itemId = OLD_ITEM): Promise<string> {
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
    accounts: [seedAccount({ providerAccountId: "old-acc", providerItemId: itemId })],
    transactions: oldRows,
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

function sync(db: Database, state: Bank, now: Date) {
  return syncAllConnections(db, depsOf(state), {
    now,
    deadline: new Date(Date.now() + 5 * 60_000),
  });
}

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

      expect(await replace(db, bank(), userA, connectionId)).toEqual({ status: "ok" });

      const after = await stored(db, connectionId);
      expect(after.connection).toMatchObject({
        providerItemId: NEW_ITEM,
        institutionProviderId: "999",
        institutionName: "Itaú",
        consentId: before.connection.consentId,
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
          reconcileFrom: "2026-08-02",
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

  it("refuses an item the user already has, this connection's own included", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA);
      await seeded(db, userA, "second-item");

      for (const itemId of [OLD_ITEM, "second-item"]) {
        expect(await replace(db, bank(), userA, connectionId, itemId)).toEqual({
          status: "already_connected",
        });
      }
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
