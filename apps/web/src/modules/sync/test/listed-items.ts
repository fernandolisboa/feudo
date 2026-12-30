import { eq } from "drizzle-orm";

import { silentNotifier } from "@/modules/notifications/test/fake-push-sender";
import { encryptSecret, PROVIDER_CREDENTIALS_PURPOSE } from "@/platform/crypto";
import type { Database } from "@/platform/db/client";

import type { DataProvider, NormalizedAccount } from "../provider/provider";
import { createSyncUserRepository } from "../repository";
import { bankAccount } from "../schema";
import { addConnection, syncAllConnections, type SyncDeps } from "../service";
import { seedAccount, seedTransaction } from "./seed-synced-connection";
import type { Confirmation } from "../validation";
import type { SeededUser } from "./with-two-users";

// Items a test spells out account by account, read through the real service.
const ENCRYPTION_KEY = "integration-test-encryption-key-with-32-chars";

export type Listed = {
  name: string;
  rows?: number;
  // The first of amounts that grow by one, or one amount for every row.
  amounts?: number;
  sameAmount?: number;
  holder?: string;
  balance?: number;
  type?: string;
  dueDate?: string;
};
export type Items = Record<string, Listed[]>;
// When the provider last read each item's bank; absent leaves it unsaid.
export type ReadAt = Record<string, Date>;

export const item = (digit: number) => `00000000-0000-4000-8000-${String(digit).padStart(12, "0")}`;
export const FIRST = item(1);
export const REMADE = item(2);
export const OTHER = item(3);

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
      holderDocumentHash: each.holder ?? null,
    }),
  );
}

function rowsOf(itemId: string, listed: Listed) {
  return Array.from({ length: listed.rows ?? 0 }, (_, index) =>
    seedTransaction({
      providerAccountId: accountIdOf(itemId, listed),
      providerTransactionId: `${accountIdOf(itemId, listed)}:${String(index)}`,
      date: daysAgo(10 - index),
      amountCentavos: -(listed.sameAmount ?? (listed.amounts ?? 100) + index),
      description: `COMPRA ${String(index)}`,
    }),
  );
}

function providerOf(items: Items, updating: ReadonlySet<string>, readAt: ReadAt): DataProvider {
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
                      lastUpdatedAt: readAt[itemId] ?? null,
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

export const depsOf = (
  items: Items,
  updating: ReadonlySet<string> = new Set(),
  readAt: ReadAt = {},
): SyncDeps => ({
  provider: providerOf(items, updating, readAt),
  encryptionKey: ENCRYPTION_KEY,
  notifier: silentNotifier,
});

export async function saveCredentials(db: Database, user: SeededUser) {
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

export async function add(
  db: Database,
  items: Items,
  user: SeededUser,
  providerItemId: string,
  {
    readAt,
    ...extra
  }: { institutionName?: string; confirmation?: Confirmation; readAt?: ReadAt } = {},
) {
  await saveCredentials(db, user);
  const deps = depsOf(items, new Set(), readAt);
  return addConnection({ providerItemId, ...extra }, user.session, db, deps);
}

export const inHouseholdOf = (user: SeededUser, householdId: string): SeededUser => ({
  ...user,
  session: { ...user.session, householdId },
});

export async function householdsByAccount(db: Database): Promise<Record<string, string | null>> {
  const rows = await db.select().from(bankAccount);
  return Object.fromEntries(rows.map((row) => [row.providerAccountId, row.householdId]));
}

export async function accountIn(db: Database, itemId: string, name: string) {
  const [row] = await db
    .select()
    .from(bankAccount)
    .where(eq(bankAccount.providerAccountId, `${itemId}:${name}`));
  if (!row) {
    throw new Error(`no account ${name}`);
  }
  return row;
}

export const syncAll = (db: Database, items: Items, readAt?: ReadAt) =>
  syncAllConnections(db, depsOf(items, new Set(), readAt), {
    deadline: new Date(Date.now() + 120_000),
  });
