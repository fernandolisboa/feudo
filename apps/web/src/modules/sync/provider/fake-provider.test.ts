import { matchReconnectedItem, type ReconnectedAccount } from "@feudo/core";
import { describe, expect, it } from "vitest";

import { createDocumentHasher } from "../document-hash";
import {
  FAKE_INVALID_CLIENT_SECRET,
  FAKE_ITEM_BANCO_RECONNECTED,
  FAKE_ITEM_BANCO_FIXTURE,
  FAKE_ITEM_CORRETORA_FIXTURE,
  FAKE_ITEM_RESERVA_FIXTURE,
  FAKE_RESERVA_CHECKING_ACCOUNT,
  fakeTransactionsFor,
} from "./fake-fixtures";
import { createFakeProvider } from "./fake-provider";
import { ProviderReadAbortedError } from "./provider";

const provider = createFakeProvider(
  createDocumentHasher("unit-test-document-hash-key-with-32-chars!!"),
);

async function client() {
  const outcome = await provider.authenticate({ clientId: "any", clientSecret: "any" });
  if (outcome.status !== "ok") {
    throw new Error("expected ok");
  }
  return outcome.client;
}

describe("createFakeProvider", () => {
  it("accepts any credentials except the reserved invalid secret", async () => {
    await expect(
      provider.authenticate({ clientId: "any", clientSecret: FAKE_INVALID_CLIENT_SECRET }),
    ).resolves.toEqual({ status: "invalid_credentials" });
    await expect(
      provider.authenticate({ clientId: "any", clientSecret: "ok" }),
    ).resolves.toMatchObject({ status: "ok" });
  });

  it("describes only the fixture items", async () => {
    const fake = await client();
    await expect(fake.describeConnection(FAKE_ITEM_BANCO_FIXTURE)).resolves.toMatchObject({
      status: "ok",
      connection: { institutionName: "Banco Fixture" },
    });
    await expect(fake.describeConnection(FAKE_ITEM_CORRETORA_FIXTURE)).resolves.toMatchObject({
      status: "ok",
      connection: { institutionName: "Corretora Fixture" },
    });
    await expect(fake.describeConnection("unknown")).resolves.toEqual({ status: "not_found" });
  });

  it("returns normalized fixture accounts and positions", async () => {
    const fake = await client();
    const accounts = await fake.listAccounts(FAKE_ITEM_BANCO_FIXTURE);
    expect(accounts).toHaveLength(4);
    expect(accounts.every((account) => Number.isInteger(account.balanceCentavos))).toBe(true);
    const positions = await fake.listInvestmentPositions(FAKE_ITEM_CORRETORA_FIXTURE);
    expect(positions).toHaveLength(1);
    expect(positions[0]?.type).toBe("investment");
    await expect(fake.listAccounts("unknown")).resolves.toEqual([]);
  });

  it("filters transactions by the since date", async () => {
    const fake = await client();
    const all = await fake.listTransactionsSince(
      { providerAccountId: "a1000000-0000-4000-8000-000000000001", currency: "BRL" },
      "2026-09-01",
    );
    const later = await fake.listTransactionsSince(
      { providerAccountId: "a1000000-0000-4000-8000-000000000001", currency: "BRL" },
      "2026-09-17",
    );
    expect(all).toHaveLength(3);
    expect(later).toHaveLength(1);
  });

  it("has nothing newly created and finds transactions by id", async () => {
    const fake = await client();
    const account = {
      providerAccountId: "a1000000-0000-4000-8000-000000000001",
      currency: "BRL",
    };
    await expect(fake.listTransactionsCreatedSince(account, new Date(0))).resolves.toEqual([]);
    const found = await fake.findTransactions(account, [
      "c1000000-0000-4000-8000-000000000002",
      "missing",
    ]);
    expect(found.map((transaction) => transaction.providerTransactionId)).toEqual([
      "c1000000-0000-4000-8000-000000000002",
    ]);
  });

  it("dates the reserve fixture's fixed costs two to four months before now", () => {
    const transactions = fakeTransactionsFor(
      FAKE_RESERVA_CHECKING_ACCOUNT,
      new Date("2027-01-01T01:00:00.000Z"),
    );
    expect(transactions.map((transaction) => transaction.date)).toEqual([
      "2026-11-10T15:00:00.000Z",
      "2026-10-10T15:00:00.000Z",
      "2026-09-10T15:00:00.000Z",
    ]);
    expect(transactions.every((transaction) => transaction.amount === -1500)).toBe(true);
  });

  it("describes the reserve fixture item with its accounts and investment", async () => {
    const fake = await client();
    await expect(fake.describeConnection(FAKE_ITEM_RESERVA_FIXTURE)).resolves.toMatchObject({
      status: "ok",
      connection: { institutionName: "Banco Reserva Fixture" },
    });
    await expect(fake.listAccounts(FAKE_ITEM_RESERVA_FIXTURE)).resolves.toHaveLength(2);
    await expect(fake.listInvestmentPositions(FAKE_ITEM_RESERVA_FIXTURE)).resolves.toHaveLength(1);
  });

  it("rejects authenticate itself when the run's own signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      provider.authenticate(
        { clientId: "any", clientSecret: "any" },
        { signal: controller.signal },
      ),
    ).rejects.toThrow(ProviderReadAbortedError);
  });

  it("throws from a client read once the run's own signal aborts after authenticating", async () => {
    const controller = new AbortController();
    const outcome = await provider.authenticate(
      { clientId: "any", clientSecret: "any" },
      { signal: controller.signal },
    );
    if (outcome.status !== "ok") throw new Error("expected ok");
    controller.abort();

    expect(() => outcome.client.listAccounts(FAKE_ITEM_BANCO_FIXTURE)).toThrow(
      ProviderReadAbortedError,
    );
  });
});

describe("the reconnected Banco Fixture", () => {
  async function read(itemId: string): Promise<ReconnectedAccount[]> {
    const fake = await client();
    const accounts = [
      ...(await fake.listAccounts(itemId)),
      ...(await fake.listInvestmentPositions(itemId)),
    ];
    return Promise.all(
      accounts.map(async (account) => ({
        ...account,
        key: account.providerAccountId,
        transactions: (await fake.listTransactionsSince(account, "2000-01-01")).map((row) => ({
          ...row,
          key: row.providerTransactionId,
        })),
      })),
    );
  }

  it("is the same accounts and transactions, every one under a new id", async () => {
    const before = await read(FAKE_ITEM_BANCO_FIXTURE);
    const after = await read(FAKE_ITEM_BANCO_RECONNECTED);
    const ids = (accounts: ReconnectedAccount[]) =>
      accounts.flatMap((each) => [each.key, ...each.transactions.map((row) => row.key)]);

    expect(ids(after).filter((id) => ids(before).includes(id))).toEqual([]);
    const result = matchReconnectedItem(
      before.map((account) => ({ ...account, closed: false })),
      after,
      "2000-01-01",
    );
    if (result.status !== "ok") {
      throw new Error("expected a match");
    }
    expect(result.accounts).toHaveLength(before.length);
    expect(result.accounts.flatMap((each) => each.missing)).toEqual([]);
    expect(result.accounts.flatMap((each) => each.transactions)).toHaveLength(
      before.flatMap((each) => each.transactions).length,
    );
  });
});
