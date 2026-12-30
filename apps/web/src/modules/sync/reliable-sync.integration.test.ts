import { eq, inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { householdScope } from "@/modules/households";
import {
  internalTransferMark,
  transactionCategorization,
  transactionLink,
} from "@/modules/ledger/schema";
import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";

import {
  ProviderListingTooLongError,
  ProviderReadAbortedError,
  ProviderUnavailableError,
  type DataProvider,
  type NormalizedTransaction,
} from "./provider/provider";
import { ConnectionNotOwnedError, createSyncUserRepository } from "./repository";
import { bankAccount, bankConnection, bankTransaction } from "./schema";
import { addConnection, syncAllConnections, type SyncDeps } from "./service";
import { seedAccount, seedSyncedConnection, seedTransaction } from "./test/seed-synced-connection";
import { withTwoUsers, type TwoUsers } from "./test/with-two-users";
import { transactionsSince } from "./transactions-window";

import type { Database } from "@/platform/db/client";

const ENCRYPTION_KEY = "integration-test-encryption-key-with-32-chars";
const ITEM = "scripted-item-fixture";
const CONNECTED_AT = new Date("2026-01-05T10:00:00.000Z");
const LAST_SYNC = new Date("2026-09-20T06:00:00.000Z");
const NOW = new Date("2026-09-22T06:00:00.000Z");
const INCREMENTAL_FROM = "2026-09-13";
const PROVIDER_READ_BANK_AT = new Date("2026-09-21T23:00:00.000Z");

type Call =
  | { read: "since"; account: string; since: string }
  | { read: "createdSince"; account: string; since: string }
  | { read: "find"; account: string; ids: string[] }
  | { read: "accounts" };

type Bank = {
  itemMissing: boolean;
  needsReauthorization: boolean;
  lastUpdatedAt: Date | null;
  accountIds: string[];
  posted: NormalizedTransaction[];
  created: NormalizedTransaction[];
  calls: Call[];
  failSince: Map<string, Error>;
  failFind: Error | null;
  failFindOf: string | null;
  failCreated: Error | null;
  onListAccounts: (() => Promise<void>) | null;
};

function bank(overrides: Partial<Bank> = {}): Bank {
  return {
    itemMissing: false,
    needsReauthorization: false,
    lastUpdatedAt: PROVIDER_READ_BANK_AT,
    accountIds: ["acc-1"],
    posted: [],
    created: [],
    calls: [],
    failSince: new Map(),
    failFind: null,
    failFindOf: null,
    failCreated: null,
    onListAccounts: null,
    ...overrides,
  };
}

const account = (providerAccountId: string) =>
  seedAccount({ providerAccountId, providerItemId: ITEM });

function providerOf(state: Bank): DataProvider {
  return {
    name: "fake",
    authenticate: () =>
      Promise.resolve({
        status: "ok",
        client: {
          describeConnection: (itemId) =>
            Promise.resolve(
              state.itemMissing
                ? { status: "not_found" }
                : {
                    status: "ok",
                    connection: {
                      providerItemId: itemId,
                      institutionName: "Banco Fixture",
                      institutionProviderId: "601",
                      lastUpdatedAt: state.lastUpdatedAt,
                      needsReauthorization: state.needsReauthorization,
                      isUpdating: false,
                    },
                  },
            ),
          listAccounts: async () => {
            state.calls.push({ read: "accounts" });
            await state.onListAccounts?.();
            return state.needsReauthorization ? [] : state.accountIds.map(account);
          },
          listInvestmentPositions: () => Promise.resolve([]),
          listTransactionsSince: ({ providerAccountId }, since) => {
            state.calls.push({ read: "since", account: providerAccountId, since });
            const failure = state.failSince.get(providerAccountId);
            if (failure) {
              return Promise.reject(failure);
            }
            return Promise.resolve(
              state.posted.filter(
                (row) => row.providerAccountId === providerAccountId && row.date >= since,
              ),
            );
          },
          listTransactionsCreatedSince: ({ providerAccountId }, since) => {
            state.calls.push({
              read: "createdSince",
              account: providerAccountId,
              since: since.toISOString(),
            });
            if (state.failCreated) {
              return Promise.reject(state.failCreated);
            }
            return Promise.resolve(
              state.created.filter((row) => row.providerAccountId === providerAccountId),
            );
          },
          findTransactions: ({ providerAccountId }, ids) => {
            state.calls.push({ read: "find", account: providerAccountId, ids });
            if (state.failFind) {
              return Promise.reject(state.failFind);
            }
            if (state.failFindOf !== null && ids.includes(state.failFindOf)) {
              return Promise.reject(new ProviderUnavailableError("down", 502));
            }
            return Promise.resolve(
              state.posted.filter(
                (row) =>
                  row.providerAccountId === providerAccountId &&
                  ids.includes(row.providerTransactionId),
              ),
            );
          },
        },
      }),
  };
}

function depsOf(state: Bank): SyncDeps {
  return { provider: providerOf(state), encryptionKey: ENCRYPTION_KEY, notifier: silentNotifier };
}

async function saveCredentials(db: Database, user: TwoUsers["userA"]): Promise<void> {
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
}

const tx = (id: string, date: string, overrides: Partial<NormalizedTransaction> = {}) =>
  seedTransaction({ providerTransactionId: id, date, ...overrides });

async function seeded(
  db: Database,
  user: TwoUsers["userA"],
  transactions: NormalizedTransaction[],
  accountIds: string[] = ["acc-1"],
): Promise<string> {
  await saveCredentials(db, user);
  const { connectionId } = await seedSyncedConnection(db, user, {
    household: householdScope(user.session),
    itemId: ITEM,
    syncedAt: LAST_SYNC,
    accounts: accountIds.map(account),
    transactions,
  });
  await db
    .update(bankConnection)
    .set({ createdAt: CONNECTED_AT, wideReadAttemptedAt: LAST_SYNC })
    .where(eq(bankConnection.id, connectionId));
  return connectionId;
}

function run(db: Database, state: Bank) {
  return syncAllConnections(db, depsOf(state), {
    now: NOW,
    deadline: new Date(Date.now() + 5 * 60_000),
  });
}

async function rowsOf(db: Database, connectionId: string) {
  const rows = await db
    .select({
      id: bankTransaction.id,
      providerId: bankTransaction.providerTransactionId,
      date: bankTransaction.date,
      description: bankTransaction.description,
      removedAt: bankTransaction.removedAt,
    })
    .from(bankTransaction)
    .innerJoin(bankAccount, eq(bankAccount.id, bankTransaction.accountId))
    .where(eq(bankAccount.connectionId, connectionId));
  return new Map(rows.map((row) => [row.providerId, row]));
}

async function connectionRow(db: Database, connectionId: string) {
  const [row] = await db.select().from(bankConnection).where(eq(bankConnection.id, connectionId));
  if (!row) {
    throw new Error("connection missing");
  }
  return row;
}

async function setRereadSince(db: Database, connectionId: string, since: string): Promise<void> {
  await db
    .update(bankConnection)
    .set({ rereadSince: since })
    .where(eq(bankConnection.id, connectionId));
}

const transactionReads = (state: Bank) =>
  state.calls.filter((call) => call.read === "since" || call.read === "createdSince");

describe("late postings", () => {
  it("reads what was created since a week before the last sync, then the dated window", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const late = tx("late", "2026-07-01");
      const state = bank({ posted: [tx("known", "2026-09-19")], created: [late] });

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "createdSince", account: "acc-1", since: "2026-09-13T06:00:00.000Z" },
        { read: "since", account: "acc-1", since: INCREMENTAL_FROM },
      ]);
      expect((await rowsOf(db, connectionId)).get("late")?.date).toBe("2026-07-01");
    });
  });

  it("lets the dated read win over the created one for the same id", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({
        created: [tx("known", "2026-09-19", { description: "FIRST" })],
        posted: [tx("known", "2026-09-19", { description: "SETTLED" })],
      });

      await run(db, state);

      expect((await rowsOf(db, connectionId)).get("known")?.description).toBe("SETTLED");
    });
  });

  it("reads the backfill window for an account new on an old connection", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({
        accountIds: ["acc-1", "acc-new"],
        posted: [tx("known", "2026-09-19")],
      });

      await run(db, state);

      expect(transactionReads(state).filter((call) => call.account === "acc-new")).toEqual([
        { read: "since", account: "acc-new", since: transactionsSince(NOW, null) },
      ]);
    });
  });

  it("narrows the next backfill when an account reading it offers too long a listing", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({
        accountIds: ["acc-1", "acc-new"],
        posted: [tx("known", "2026-09-19")],
        failSince: new Map([["acc-new", new ProviderListingTooLongError("transactions")]]),
      });

      await run(db, state);

      expect((await connectionRow(db, connectionId)).firstSyncSince).toBe("2026-08-01");
    });
  });

  it("does not narrow from a weekly wide read, which the next run does not repeat", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await db
        .update(bankConnection)
        .set({ wideReadAttemptedAt: null })
        .where(eq(bankConnection.id, connectionId));
      const state = bank({
        accountIds: ["acc-1", "acc-new"],
        posted: [tx("known", "2026-09-19")],
        failSince: new Map([["acc-new", new ProviderListingTooLongError("transactions")]]),
      });

      await run(db, state);

      expect((await connectionRow(db, connectionId)).firstSyncSince).toBeNull();
    });
  });

  it("does not narrow when every account was reading incrementally", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({
        failSince: new Map([["acc-1", new ProviderListingTooLongError("transactions")]]),
      });

      await run(db, state);

      expect((await connectionRow(db, connectionId)).firstSyncSince).toBeNull();
    });
  });

  it("reads the backfill window and no created-since when a connection never synced", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await db
        .update(bankConnection)
        .set({ lastSyncedAt: null })
        .where(eq(bankConnection.id, connectionId));
      const state = bank({ posted: [tx("known", "2026-09-19")] });

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "since", account: "acc-1", since: transactionsSince(NOW, null) },
      ]);
    });
  });
});

describe("a created-since listing that is too long", () => {
  it("is given up on, so a narrowed connection still syncs by date", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, []);
      await db
        .update(bankConnection)
        .set({ firstSyncSince: "2026-08-01" })
        .where(eq(bankConnection.id, connectionId));
      await run(db, bank({ posted: [tx("first", "2026-09-19")] }));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

      const result = await run(
        db,
        bank({
          posted: [tx("first", "2026-09-19"), tx("next", "2026-09-21")],
          failCreated: new ProviderListingTooLongError("transactions"),
        }),
      );

      expect(result).toMatchObject({ synced: 1, failed: 0 });
      expect((await rowsOf(db, connectionId)).has("next")).toBe(true);
      expect(warn.mock.calls.flat()).toEqual([
        `sync: connection ${connectionId}'s transactions created-since listing exceeded the page cap, reading by date only`,
      ]);
      warn.mockRestore();
    });
  });

  it("is the only read forgiven: other failures of it still fail the connection", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({ failCreated: new ProviderUnavailableError("down") });

      expect(await run(db, state)).toMatchObject({ synced: 0, failed: 1 });
    });
  });
});

describe("an old narrowing date", () => {
  it("gives way to a later one, so a new very large account can still be read", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await db
        .update(bankConnection)
        .set({ firstSyncSince: "2025-11-01" })
        .where(eq(bankConnection.id, connectionId));
      const state = bank({
        accountIds: ["acc-1", "acc-new"],
        posted: [tx("known", "2026-09-19")],
        failSince: new Map([["acc-new", new ProviderListingTooLongError("transactions")]]),
      });

      await run(db, state);

      expect((await connectionRow(db, connectionId)).firstSyncSince).toBe("2026-08-01");
    });
  });

  it("is never moved back to an earlier one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, []);
      const repository = createSyncUserRepository(userA.scope);
      await repository.narrowFirstSync(db, connectionId, "2026-08-01");

      await repository.narrowFirstSync(db, connectionId, "2026-06-01");

      expect((await connectionRow(db, connectionId)).firstSyncSince).toBe("2026-08-01");
    });
  });
});

describe("an account whose rows were all removed", () => {
  it("still reads incrementally", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seeded(db, userA, [tx("gone", "2026-09-19")]);
      await db.update(bankTransaction).set({ removedAt: CONNECTED_AT });
      const state = bank();

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "createdSince", account: "acc-1", since: "2026-09-13T06:00:00.000Z" },
        { read: "since", account: "acc-1", since: INCREMENTAL_FROM },
      ]);
    });
  });
});

describe("removed transactions", () => {
  it("marks a row the provider no longer has, and leaves older rows alone", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("gone", "2026-09-19"),
        tx("kept", "2026-09-18"),
        tx("old", "2026-08-01"),
      ]);
      const state = bank({ posted: [tx("kept", "2026-09-18")] });

      await run(db, state);

      expect(state.calls).toContainEqual({ read: "find", account: "acc-1", ids: ["gone"] });
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("gone")?.removedAt).toEqual(NOW);
      expect(rows.get("kept")?.removedAt).toBeNull();
      expect(rows.get("old")?.removedAt).toBeNull();
    });
  });

  it("redates, rather than removes, a row found again by id", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("moved", "2026-09-19")]);
      const state = bank({ posted: [tx("moved", "2026-09-01")] });

      await run(db, state);

      const row = (await rowsOf(db, connectionId)).get("moved");
      expect(row).toMatchObject({ date: "2026-09-01", removedAt: null });
    });
  });

  it("removes nothing when the confirmation fails, and still stores the rest", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("gone", "2026-09-19")]);
      const state = bank({
        posted: [tx("fresh", "2026-09-21")],
        failFind: new ProviderUnavailableError("down", 503),
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

      const result = await run(db, state);

      expect(result).toMatchObject({ synced: 1, failed: 0 });
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("gone")?.removedAt).toBeNull();
      expect(rows.has("fresh")).toBe(true);
      expect(warn.mock.calls.flat()).toEqual([
        `sync: confirming removed transactions of one account of connection ${connectionId} failed, none marked (ProviderUnavailableError status=503)`,
      ]);
      warn.mockRestore();
    });
  });

  it("aborts the connection when the confirmation is cut by the run deadline", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("gone", "2026-09-19")]);
      const state = bank({
        posted: [tx("fresh", "2026-09-21")],
        failFind: new ProviderReadAbortedError("v2/transactions"),
      });

      const result = await run(db, state);

      expect(result).toMatchObject({ synced: 0, failed: 1 });
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("gone")?.removedAt).toBeNull();
      expect(rows.has("fresh")).toBe(false);
    });
  });

  it("keeps the row and its manual category and mark, which return when the id reappears", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("flaky", "2026-09-19")]);
      const before = (await rowsOf(db, connectionId)).get("flaky");
      if (!before) throw new Error("seed failed");
      await db.insert(transactionCategorization).values({
        transactionId: before.id,
        productSubcategoryId: "food.groceries",
        categorizedByUserId: userA.id,
      });
      await db.insert(internalTransferMark).values({
        transactionId: before.id,
        isInternalTransfer: true,
        markedByUserId: userA.id,
      });
      const annotations = async () => [
        (
          await db
            .select()
            .from(transactionCategorization)
            .where(eq(transactionCategorization.transactionId, before.id))
        ).length,
        (
          await db
            .select()
            .from(internalTransferMark)
            .where(eq(internalTransferMark.transactionId, before.id))
        ).length,
      ];

      await run(db, bank());
      expect((await rowsOf(db, connectionId)).get("flaky")?.removedAt).toEqual(NOW);
      expect(await annotations()).toEqual([1, 1]);

      await run(db, bank({ posted: [tx("flaky", "2026-09-19")] }));
      expect((await rowsOf(db, connectionId)).get("flaky")).toMatchObject({
        id: before.id,
        removedAt: null,
      });
      expect(await annotations()).toEqual([1, 1]);
    });
  });

  it("finds a row that was replaced under a new id dated before the window", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("first-id", "2026-09-02")]);
      const replacement = tx("second-id", "2026-09-03");
      const state = bank({ posted: [replacement], created: [replacement] });

      await run(db, state);

      const rows = await rowsOf(db, connectionId);
      expect(rows.get("first-id")?.removedAt).toEqual(NOW);
      expect(rows.get("second-id")?.removedAt).toBeNull();
    });
  });

  it("looks a week either side of an old new row, and no further", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seeded(db, userA, [
        tx("week-before", "2026-08-03"),
        tx("week-after", "2026-08-17"),
        tx("too-early", "2026-08-02"),
        tx("too-late", "2026-08-18"),
      ]);
      const late = tx("late", "2026-08-10");
      const state = bank({ posted: [late], created: [late] });

      await run(db, state);

      const asked = state.calls.flatMap((call) => (call.read === "find" ? call.ids : []));
      expect(asked.sort()).toEqual(["week-after", "week-before"]);
    });
  });

  it("catches a pending row dated before the window that settled under a new id inside it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("pending", "2026-09-11")]);
      const settled = tx("settled", "2026-09-14");

      await run(db, bank({ posted: [settled], created: [settled] }));

      const rows = await rowsOf(db, connectionId);
      expect(rows.get("pending")?.removedAt).toEqual(NOW);
      expect(rows.get("settled")?.removedAt).toBeNull();
    });
  });

  it("marks new removals even when rechecking the removed rows fails", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("earlier", "2026-09-19"),
        tx("gone", "2026-09-18"),
      ]);
      const earlier = new Date("2026-09-01T06:00:00.000Z");
      await db
        .update(bankTransaction)
        .set({ removedAt: earlier })
        .where(eq(bankTransaction.providerTransactionId, "earlier"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

      const result = await run(db, bank({ failFindOf: "earlier" }));

      expect(result).toMatchObject({ synced: 1, failed: 0 });
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("gone")?.removedAt).toEqual(NOW);
      expect(rows.get("earlier")?.removedAt).toEqual(earlier);
      expect(warn.mock.calls.flat()).toEqual([
        `sync: rechecking removed transactions of one account of connection ${connectionId} failed, none restored (ProviderUnavailableError status=502)`,
      ]);
      warn.mockRestore();
    });
  });

  it("rechecks only the 200 most recently removed rows of an account", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const ids = Array.from({ length: 201 }, (_, index) => `removed-${String(index)}`);
      await seeded(
        db,
        userA,
        ids.map((id) => tx(id, "2026-09-19")),
      );
      await db.update(bankTransaction).set({ removedAt: new Date("2026-09-10T06:00:00.000Z") });
      await db
        .update(bankTransaction)
        .set({ removedAt: new Date("2026-09-01T06:00:00.000Z") })
        .where(eq(bankTransaction.providerTransactionId, "removed-7"));
      const state = bank();

      await run(db, state);

      const asked = state.calls.flatMap((call) => (call.read === "find" ? call.ids : []));
      expect(asked).toHaveLength(200);
      expect(asked).not.toContain("removed-7");
    });
  });

  it("brings back a removed row that reappears outside both windows", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("back", "2026-09-14")]);
      const before = (await rowsOf(db, connectionId)).get("back");
      if (!before) throw new Error("seed failed");
      await db.insert(transactionCategorization).values({
        transactionId: before.id,
        productSubcategoryId: "food.groceries",
        categorizedByUserId: userA.id,
      });
      await run(db, bank());
      expect((await rowsOf(db, connectionId)).get("back")?.removedAt).toEqual(NOW);

      const state = bank({ posted: [tx("back", "2026-06-01")] });
      await run(db, state);

      expect(state.calls).toContainEqual({ read: "find", account: "acc-1", ids: ["back"] });
      expect((await rowsOf(db, connectionId)).get("back")).toMatchObject({
        id: before.id,
        date: "2026-06-01",
        removedAt: null,
      });
      expect(
        await db
          .select()
          .from(transactionCategorization)
          .where(eq(transactionCategorization.transactionId, before.id)),
      ).toHaveLength(1);
    });
  });

  it("keeps the original removal date, and stops asking after 60 days", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("recent", "2026-09-19"),
        tx("ancient", "2026-09-18"),
      ]);
      const removedAt = new Date("2026-08-01T06:00:00.000Z");
      const setRemovedAt = (providerId: string, value: Date) =>
        db
          .update(bankTransaction)
          .set({ removedAt: value })
          .where(eq(bankTransaction.providerTransactionId, providerId));
      await setRemovedAt("recent", removedAt);
      await setRemovedAt("ancient", new Date("2026-07-01T06:00:00.000Z"));
      const state = bank();

      await run(db, state);

      expect(state.calls.filter((call) => call.read === "find")).toEqual([
        { read: "find", account: "acc-1", ids: ["recent"] },
      ]);
      expect((await rowsOf(db, connectionId)).get("recent")?.removedAt).toEqual(removedAt);
    });
  });

  it("asks for nothing by id when nothing is missing", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({ posted: [tx("known", "2026-09-19")] });

      await run(db, state);

      expect(state.calls.filter((call) => call.read === "find")).toEqual([]);
    });
  });

  it("never lists or marks another user's transactions", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const own = await seeded(db, userA, [tx("shared-id", "2026-09-19")]);
      const other = await seeded(db, userB, [tx("shared-id", "2026-09-19")]);
      const repository = createSyncUserRepository(userA.scope);

      await expect(
        repository.listLiveTransactionIds(db, other, "acc-1", { since: "2026-09-01", around: [] }),
      ).rejects.toThrow(ConnectionNotOwnedError);
      await expect(
        repository.listRemovedTransactionIds(db, other, "acc-1", {
          since: CONNECTED_AT,
          itemReplacedAt: null,
        }),
      ).rejects.toThrow(ConnectionNotOwnedError);
      await expect(repository.lockConnectionItem(db, other, ITEM)).rejects.toThrow(
        ConnectionNotOwnedError,
      );
      await expect(repository.listReconnectionAccounts(db, other, "2026-01-01")).rejects.toThrow(
        ConnectionNotOwnedError,
      );
      await expect(
        repository.replaceItem(db, other, {
          providerItemId: "mine",
          institutionProviderId: "1",
          replacedAt: NOW,
          consent: { scopeVersion: "v", scopeText: "text" },
        }),
      ).rejects.toThrow(ConnectionNotOwnedError);
      await expect(repository.adoptProviderIds(db, other, [])).rejects.toThrow(
        ConnectionNotOwnedError,
      );
      await expect(repository.clearRereadSince(db, other, "2026-03-01")).rejects.toThrow(
        ConnectionNotOwnedError,
      );
      await expect(
        repository.markTransactionsRemoved(
          db,
          other,
          [{ providerAccountId: "acc-1", providerTransactionIds: ["shared-id"] }],
          { removedAt: NOW },
        ),
      ).rejects.toThrow(ConnectionNotOwnedError);
      await repository.markTransactionsRemoved(
        db,
        own,
        [{ providerAccountId: "acc-1", providerTransactionIds: ["shared-id"] }],
        { removedAt: NOW },
      );

      expect((await rowsOf(db, own)).get("shared-id")?.removedAt).toEqual(NOW);
      expect((await rowsOf(db, other)).get("shared-id")?.removedAt).toBeNull();
    });
  });
});

describe("an expired authorization", () => {
  it("reads nothing else, closes and removes nothing, and keeps the last sync time", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({ needsReauthorization: true, accountIds: [] });

      const result = await run(db, state);

      expect(result).toMatchObject({ synced: 0, failed: 1 });
      expect(state.calls).toEqual([]);
      const connection = await connectionRow(db, connectionId);
      expect(connection.lastSyncError).toBe("reauthorization_required");
      expect(connection.lastSyncedAt).toEqual(LAST_SYNC);
      const [stored] = await db
        .select()
        .from(bankAccount)
        .where(eq(bankAccount.connectionId, connectionId));
      expect(stored).toMatchObject({ closedAt: null, balanceCentavos: 123456 });
      expect((await rowsOf(db, connectionId)).get("known")?.removedAt).toBeNull();
    });
  });

  it("reports an item the provider no longer finds as such", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, []);
      const state = bank({ itemMissing: true });

      await run(db, state);

      expect(state.calls).toEqual([]);
      expect((await connectionRow(db, connectionId)).lastSyncError).toBe("item_not_found");
    });
  });

  it("refuses to add a connection that needs reauthorization", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await saveCredentials(db, userA);
      const state = bank({ needsReauthorization: true });

      const outcome = await addConnection(
        { providerItemId: ITEM },
        userA.session,
        db,
        depsOf(state),
      );

      expect(outcome.status).toBe("reauthorization_required");
      expect(state.calls).toEqual([]);
      expect(await db.select().from(bankConnection)).toEqual([]);
    });
  });
});

describe("when the provider last read the bank", () => {
  it("is stored on creation and by every sync, keeping the last known one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await saveCredentials(db, userA);
      const added = await addConnection(
        { providerItemId: ITEM },
        userA.session,
        db,
        depsOf(bank()),
      );
      if (added.status !== "ok") throw new Error("expected ok");
      expect((await connectionRow(db, added.connectionId)).providerUpdatedAt).toEqual(
        PROVIDER_READ_BANK_AT,
      );

      const later = new Date("2026-09-22T02:00:00.000Z");
      await run(db, bank({ lastUpdatedAt: later }));
      expect((await connectionRow(db, added.connectionId)).providerUpdatedAt).toEqual(later);

      await run(db, bank({ lastUpdatedAt: null }));
      expect((await connectionRow(db, added.connectionId)).providerUpdatedAt).toEqual(later);
    });
  });
});

describe("a requested re-read", () => {
  it("is never asked for by itself: nothing outside the 7-day window is requested", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      const state = bank({ posted: [tx("known", "2026-09-19")] });

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "createdSince", account: "acc-1", since: "2026-09-13T06:00:00.000Z" },
        { read: "since", account: "acc-1", since: INCREMENTAL_FROM },
      ]);
      expect((await connectionRow(db, connectionId)).rereadSince).toBeNull();
    });
  });

  it("reads every account from that date, reconciles the whole window and clears itself", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("old-gone", "2026-03-10"),
        tx("older", "2026-02-10"),
      ]);
      await setRereadSince(db, connectionId, "2026-03-01");
      const state = bank({ accountIds: ["acc-1", "acc-new"] });

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "createdSince", account: "acc-1", since: "2026-09-13T06:00:00.000Z" },
        { read: "since", account: "acc-1", since: "2026-03-01" },
        { read: "since", account: "acc-new", since: transactionsSince(NOW, null) },
      ]);
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("old-gone")?.removedAt).toEqual(NOW);
      expect(rows.get("older")?.removedAt).toBeNull();
      expect((await connectionRow(db, connectionId)).rereadSince).toBeNull();
    });
  });

  it("is kept when another one was requested while this one ran", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await setRereadSince(db, connectionId, "2026-03-01");
      const state = bank({
        posted: [tx("known", "2026-09-19")],
        onListAccounts: () => setRereadSince(db, connectionId, "2026-01-01"),
      });

      await run(db, state);

      expect((await connectionRow(db, connectionId)).rereadSince).toBe("2026-01-01");
    });
  });

  it("never narrows a first sync, even with a new account reading its backfill", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await setRereadSince(db, connectionId, "2026-03-01");
      const state = bank({
        accountIds: ["acc-1", "acc-new"],
        posted: [tx("known", "2026-09-19")],
        failSince: new Map([["acc-new", new ProviderListingTooLongError("transactions")]]),
      });

      await run(db, state);

      const connection = await connectionRow(db, connectionId);
      expect(connection.lastSyncError).toBe("listing_too_long");
      expect(connection.firstSyncSince).toBeNull();
    });
  });

  it.each([
    ["listing_too_long", new ProviderListingTooLongError("transactions"), null],
    ["too_slow", new ProviderReadAbortedError("v2/transactions"), null],
    ["provider_unavailable", new ProviderUnavailableError("down"), "2026-03-01"],
  ])("after a %s failure holds %s", async (_label, failure, remaining) => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("known", "2026-09-19")]);
      await setRereadSince(db, connectionId, "2026-03-01");
      const state = bank({ failSince: new Map([["acc-1", failure]]) });
      // The deadline abort is too_slow only with a full slice, which the
      // first connection of an unhurried run has.
      const clock = () => NOW;

      await syncAllConnections(db, depsOf(state), {
        now: NOW,
        clock,
        deadline: new Date(NOW.getTime() + 5 * 60_000),
      });

      const connection = await connectionRow(db, connectionId);
      expect(connection.rereadSince).toBe(remaining);
      expect(connection.firstSyncSince).toBeNull();
    });
  });
});

describe("the weekly wide read", () => {
  const WIDE_FROM = "2026-06-24";
  const WEEK_AGO = new Date("2026-09-15T06:00:00.000Z");

  async function setConnection(
    db: Database,
    connectionId: string,
    values: Partial<typeof bankConnection.$inferInsert>,
  ): Promise<void> {
    await db.update(bankConnection).set(values).where(eq(bankConnection.id, connectionId));
  }

  it("reads ninety days once due, removes what is gone there and stamps the attempt", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("kept", "2026-09-19"),
        tx("old-gone", "2026-07-10"),
        tx("beyond", "2026-05-02"),
      ]);
      await setConnection(db, connectionId, { wideReadAttemptedAt: WEEK_AGO });
      const state = bank({ posted: [tx("kept", "2026-09-19")] });

      await run(db, state);

      expect(transactionReads(state)).toEqual([
        { read: "createdSince", account: "acc-1", since: "2026-09-13T06:00:00.000Z" },
        { read: "since", account: "acc-1", since: WIDE_FROM },
      ]);
      const rows = await rowsOf(db, connectionId);
      expect(rows.get("old-gone")?.removedAt).toEqual(NOW);
      expect(rows.get("beyond")?.removedAt).toBeNull();
      expect((await connectionRow(db, connectionId)).wideReadAttemptedAt).toEqual(NOW);
    });
  });

  it("waits for next week after a failed one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("kept", "2026-09-19")]);
      await setConnection(db, connectionId, { wideReadAttemptedAt: null });
      const failing = bank({
        failSince: new Map([["acc-1", new ProviderListingTooLongError("transactions")]]),
      });
      await run(db, failing);
      const next = bank({ posted: [tx("kept", "2026-09-19")] });

      await run(db, next);

      expect(transactionReads(failing).at(-1)).toMatchObject({ since: WIDE_FROM });
      expect(transactionReads(next).at(-1)).toMatchObject({ since: INCREMENTAL_FROM });
    });
  });

  it("is not stamped when the authorization expired or no account has history", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, []);
      await setConnection(db, connectionId, { wideReadAttemptedAt: null });

      await run(db, bank());
      expect((await connectionRow(db, connectionId)).wideReadAttemptedAt).toBeNull();

      await run(db, bank({ needsReauthorization: true }));
      expect((await connectionRow(db, connectionId)).wideReadAttemptedAt).toBeNull();
    });
  });

  it("leaves one live row when an old one is recreated under a date weeks away", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("original", "2026-07-24"),
        tx("recent", "2026-09-19"),
      ]);
      await setConnection(db, connectionId, { wideReadAttemptedAt: null });
      const state = bank({
        posted: [tx("recreated", "2026-08-14"), tx("recent", "2026-09-19")],
      });

      await run(db, state);

      const rows = await rowsOf(db, connectionId);
      expect(rows.get("original")?.removedAt).toEqual(NOW);
      expect(
        [...rows.values()].filter((row) => row.removedAt === null).map((row) => row.date),
      ).toEqual(expect.arrayContaining(["2026-08-14", "2026-09-19"]));
      expect([...rows.values()].filter((row) => row.removedAt === null)).toHaveLength(2);
    });
  });

  it("never asks about rows dated before the account's reconcile floor", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [
        tx("in-window", "2026-09-19"),
        tx("old-item", "2026-08-30"),
      ]);
      await setConnection(db, connectionId, { wideReadAttemptedAt: null });
      await db
        .update(bankAccount)
        .set({ reconcileFrom: "2026-09-01" })
        .where(eq(bankAccount.connectionId, connectionId));
      const state = bank({ created: [tx("fresh", "2026-06-26")] });

      await run(db, state);

      expect(
        state.calls.filter((call) => call.read === "find").flatMap((call) => call.ids),
      ).toEqual(["in-window"]);
      expect((await rowsOf(db, connectionId)).get("old-item")?.removedAt).toBeNull();
    });
  });

  it("asks for nothing created before the item was replaced", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await seeded(db, userA, [tx("kept", "2026-09-19")]);
      const replacedAt = new Date("2026-09-18T12:00:00.000Z");
      await setConnection(db, connectionId, { itemReplacedAt: replacedAt });
      const state = bank({ posted: [tx("kept", "2026-09-19")] });

      await run(db, state);

      expect(transactionReads(state)[0]).toEqual({
        read: "createdSince",
        account: "acc-1",
        since: replacedAt.toISOString(),
      });
    });
  });
});

describe("a transaction recreated under a new id", () => {
  const BAKERY = { description: "PADARIA FIXTURE" };
  const refund = tx("refund", "2026-09-19", {
    type: "credit",
    amountCentavos: 1000,
    description: "ESTORNO",
  });

  const runNextDay = (db: Database, state: Bank) =>
    syncAllConnections(db, depsOf(state), {
      now: new Date("2026-09-23T06:00:00.000Z"),
      deadline: new Date(Date.now() + 5 * 60_000),
    });

  async function seedTransactionRow(
    db: Database,
    user: TwoUsers["userA"],
    connectionId: string,
    row: NormalizedTransaction,
  ): Promise<void> {
    await createSyncUserRepository(user.scope).upsertTransactions(db, connectionId, [row], {
      syncedAt: LAST_SYNC,
    });
    await db
      .update(bankTransaction)
      .set({ createdAt: new Date(LAST_SYNC.getTime() + 60_000) })
      .where(
        inArray(bankTransaction.providerTransactionId, ["original", row.providerTransactionId]),
      );
  }

  async function chooseOn(db: Database, transactionId: string, creditId: string): Promise<void> {
    await db
      .insert(transactionCategorization)
      .values({ transactionId, productSubcategoryId: "housing.rent" });
    await db.insert(internalTransferMark).values({ transactionId, isInternalTransfer: false });
    await db
      .insert(transactionLink)
      .values({ debitTransactionId: transactionId, creditTransactionId: creditId, kind: "offset" });
  }

  async function choicesOf(db: Database, transactionId: string | undefined) {
    const id = transactionId ?? "";
    const categories = await db
      .select()
      .from(transactionCategorization)
      .where(eq(transactionCategorization.transactionId, id));
    const marks = await db
      .select()
      .from(internalTransferMark)
      .where(eq(internalTransferMark.transactionId, id));
    const links = await db
      .select()
      .from(transactionLink)
      .where(eq(transactionLink.debitTransactionId, id));
    return [categories.length, marks.length, links.length];
  }

  async function replaceable(db: Database, user: TwoUsers["userA"], date = "2026-09-19") {
    const connectionId = await seeded(db, user, [tx("original", date, BAKERY), refund]);
    const rows = await rowsOf(db, connectionId);
    await chooseOn(db, rows.get("original")?.id ?? "", rows.get("refund")?.id ?? "");
    return connectionId;
  }

  it("keeps its category, mark and link, and a category cleared later stays cleared", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await replaceable(db, userA);
      const state = bank({ posted: [tx("recreated", "2026-09-20", BAKERY), refund] });

      await run(db, state);
      const id = (await rowsOf(db, connectionId)).get("recreated")?.id ?? "";
      expect(await choicesOf(db, id)).toEqual([1, 1, 1]);

      await db
        .delete(transactionCategorization)
        .where(eq(transactionCategorization.transactionId, id));
      await runNextDay(db, state);

      expect(await choicesOf(db, id)).toEqual([0, 1, 1]);
    });
  });

  it("carries nothing when two rows could be the replacement", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await replaceable(db, userA);
      const state = bank({
        posted: [tx("one", "2026-09-19", BAKERY), tx("two", "2026-09-20", BAKERY), refund],
      });

      await run(db, state);

      const rows = await rowsOf(db, connectionId);
      expect(await choicesOf(db, rows.get("one")?.id)).toEqual([0, 0, 0]);
      expect(await choicesOf(db, rows.get("two")?.id)).toEqual([0, 0, 0]);
      expect(await choicesOf(db, rows.get("original")?.id)).toEqual([1, 1, 1]);
    });
  });

  it("does not take a row written late, before first seen was recorded, for a new one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await replaceable(db, userA);
      await seedTransactionRow(db, userA, connectionId, tx("sibling", "2026-09-19", BAKERY));
      const state = bank({ posted: [tx("sibling", "2026-09-19", BAKERY), refund] });

      await run(db, state);

      const rows = await rowsOf(db, connectionId);
      expect(rows.get("original")?.removedAt).toEqual(NOW);
      expect(await choicesOf(db, rows.get("sibling")?.id)).toEqual([0, 0, 0]);
    });
  });

  it("is still carried when the original is found gone only by a later wide read", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const connectionId = await replaceable(db, userA, "2026-09-11");
      const state = bank({ posted: [tx("recreated", "2026-09-14", BAKERY), refund] });

      await run(db, state);
      const id = (await rowsOf(db, connectionId)).get("recreated")?.id;
      expect(await choicesOf(db, id)).toEqual([0, 0, 0]);

      await db
        .update(bankConnection)
        .set({ wideReadAttemptedAt: null })
        .where(eq(bankConnection.id, connectionId));
      await runNextDay(db, state);

      expect(await choicesOf(db, id)).toEqual([1, 1, 1]);
    });
  });

  describe("one of two identical purchases", () => {
    const twin = (id: string) => tx(id, "2026-09-19", BAKERY);
    const nextDay = 23;

    async function categorize(db: Database, transactionId: string, subcategory = "housing.rent") {
      await db
        .insert(transactionCategorization)
        .values({ transactionId, productSubcategoryId: subcategory });
    }

    async function categoriesOf(db: Database, connectionId: string) {
      const rows = await rowsOf(db, connectionId);
      const chosen = await db.select().from(transactionCategorization);
      const byId = new Map(chosen.map((row) => [row.transactionId, row.productSubcategoryId]));
      return Object.fromEntries([...rows].map(([key, row]) => [key, byId.get(row.id) ?? null]));
    }

    async function twins(db: Database, user: TwoUsers["userA"]) {
      const connectionId = await seeded(db, user, [twin("one"), twin("two")]);
      const rows = await rowsOf(db, connectionId);
      return { connectionId, ids: ["one", "two"].map((key) => rows.get(key)?.id ?? "") };
    }

    const runOn = (db: Database, state: Bank, day: number) =>
      syncAllConnections(db, depsOf(state), {
        now: new Date(Date.UTC(2026, 8, day, 6)),
        deadline: new Date(Date.now() + 5 * 60_000),
      });

    it("carries both choices once the second replacement arrives in a later sync", async () => {
      await withTwoUsers(async ({ db, userA }) => {
        const { connectionId, ids } = await twins(db, userA);
        await categorize(db, ids[0] ?? "");
        await categorize(db, ids[1] ?? "", "leisure.travel");

        await run(db, bank({ posted: [twin("new-one")] }));
        expect((await categoriesOf(db, connectionId))["new-one"]).toBeNull();
        await runOn(db, bank({ posted: [twin("new-one"), twin("new-two")] }), nextDay);

        const after = await categoriesOf(db, connectionId);
        expect([after["new-one"], after["new-two"]].sort()).toEqual([
          "housing.rent",
          "leisure.travel",
        ]);
      });
    });

    it("keeps what a member chose on the first replacement in between", async () => {
      await withTwoUsers(async ({ db, userA }) => {
        const { connectionId, ids } = await twins(db, userA);
        for (const id of ids) {
          await categorize(db, id);
        }

        await run(db, bank({ posted: [twin("new-one")] }));
        const arrived = (await rowsOf(db, connectionId)).get("new-one")?.id ?? "";
        await categorize(db, arrived, "leisure.travel");
        await runOn(db, bank({ posted: [twin("new-one"), twin("new-two")] }), nextDay);

        expect(await categoriesOf(db, connectionId)).toMatchObject({
          "new-one": "leisure.travel",
          "new-two": "housing.rent",
        });
      });
    });

    it("leaves a carried choice cleared when its twin is replaced later", async () => {
      await withTwoUsers(async ({ db, userA }) => {
        const { connectionId, ids } = await twins(db, userA);
        for (const id of ids) {
          await categorize(db, id);
        }

        await run(db, bank({ posted: [twin("two")] }));
        const unconfirmed = new ProviderUnavailableError("down", 500);
        await runOn(db, bank({ posted: [twin("new-one")], failFind: unconfirmed }), nextDay);
        expect((await categoriesOf(db, connectionId))["new-one"]).toBe("housing.rent");
        const arrived = (await rowsOf(db, connectionId)).get("new-one")?.id ?? "";
        await db
          .delete(transactionCategorization)
          .where(eq(transactionCategorization.transactionId, arrived));
        await runOn(db, bank({ posted: [twin("new-one"), twin("new-two")] }), nextDay + 1);

        expect(await categoriesOf(db, connectionId)).toMatchObject({
          "new-one": null,
          "new-two": "housing.rent",
        });
      });
    });
  });
});
