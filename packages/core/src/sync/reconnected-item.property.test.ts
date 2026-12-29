import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  matchReconnectedItem,
  type ReconnectedAccount,
  type ReconnectedTransaction,
} from "./reconnected-item";

const READ_SINCE = "2025-09-01";

const rowArbitrary = fc.record({
  type: fc.constantFrom("debit" as const, "credit" as const),
  amountCentavos: fc.integer({ min: 1, max: 4 }),
  currency: fc.constant("BRL"),
  date: fc.integer({ min: 1, max: 20 }).map((day) => `2026-01-${String(day).padStart(2, "0")}`),
  description: fc.constantFrom("PADARIA", "MERCADO", "PIX JOAO", ""),
});

const accountsArbitrary = (rows: fc.Arbitrary<Omit<ReconnectedTransaction, "key">[]>) =>
  fc.array(rows, { minLength: 1, maxLength: 3 }).map((lists) =>
    lists.map((list, index): ReconnectedAccount => ({
      key: `account-${String(index)}`,
      type: "checking",
      productType: null,
      name: `Conta ${String(index)}`,
      currency: "BRL",
      balanceCentavos: 0,
      holderDocumentHash: null,
      dueDate: null,
      acquisitionDate: null,
      transactions: list.map((each, row) => ({ ...each, key: `${String(index)}-${String(row)}` })),
    })),
  );

const anyAccounts = accountsArbitrary(fc.array(rowArbitrary, { maxLength: 12 }));

// An account whose rows are all on one day has no overlap to prove itself by.
const provableAccounts = accountsArbitrary(
  fc
    .array(rowArbitrary, { minLength: 2, maxLength: 12 })
    .filter((rows) => new Set(rows.map((row) => row.date)).size > 1),
);

const underNewKeys = (accounts: ReconnectedAccount[]) =>
  accounts.map((account) => ({
    ...account,
    key: `new-${account.key}`,
    transactions: account.transactions.map((row) => ({ ...row, key: `new-${row.key}` })),
  }));

const open = (accounts: ReconnectedAccount[]) =>
  accounts.map((account) => ({ ...account, closed: false }));

const unique = (values: string[]) => new Set(values).size === values.length;

describe("matchReconnectedItem properties", () => {
  it("matches accounts and transactions one to one, with every overlap row accounted once", () => {
    fc.assert(
      fc.property(anyAccounts, anyAccounts, (before, after) => {
        const incoming = underNewKeys(after);
        const result = matchReconnectedItem(open(before), incoming, READ_SINCE);
        if (result.status !== "ok") {
          return;
        }
        expect(unique(result.accounts.map((each) => each.storedKey))).toBe(true);
        expect(unique(result.accounts.map((each) => each.incomingKey))).toBe(true);
        for (const match of result.accounts) {
          const old = before.find((each) => each.key === match.storedKey);
          const fresh = incoming.find((each) => each.key === match.incomingKey);
          const start = fresh?.transactions.map((row) => row.date).sort()[0];
          const overlap = (old?.transactions ?? []).filter(
            (row) => start !== undefined && row.date > start,
          );
          const paired = match.transactions.map((pair) => pair.storedKey);
          expect(unique(paired)).toBe(true);
          expect(unique(match.transactions.map((pair) => pair.incomingKey))).toBe(true);
          expect(unique(match.missing)).toBe(true);
          for (const row of overlap) {
            expect(paired.includes(row.key) !== match.missing.includes(row.key)).toBe(true);
          }
          expect(match.missing.every((key) => overlap.some((row) => row.key === key))).toBe(true);
        }
      }),
    );
  });

  it("matches everything of an item against a copy of itself under new keys", () => {
    fc.assert(
      fc.property(provableAccounts, (accounts) => {
        const result = matchReconnectedItem(open(accounts), underNewKeys(accounts), READ_SINCE);

        expect(result.status).toBe("ok");
        if (result.status !== "ok") {
          return;
        }
        expect(result.accounts).toHaveLength(accounts.length);
        for (const [index, match] of result.accounts.entries()) {
          expect(match.incomingKey).toBe(`new-${match.storedKey}`);
          expect(match.transactions).toHaveLength(accounts[index]?.transactions.length ?? 0);
          expect(match.missing).toEqual([]);
        }
      }),
    );
  });
});
