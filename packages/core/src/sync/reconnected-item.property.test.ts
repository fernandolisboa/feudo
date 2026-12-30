import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  matchReconnectedItem,
  type ReconnectedAccount,
  type ReconnectedTransaction,
} from "./reconnected-item";

const WINDOW_START = "2025-09-01";

const rowArbitrary = fc.record({
  type: fc.constantFrom("debit" as const, "credit" as const),
  amountCentavos: fc.integer({ min: 1, max: 4 }),
  currency: fc.constant("BRL"),
  date: fc.integer({ min: 1, max: 20 }).map((day) => `2026-01-${String(day).padStart(2, "0")}`),
  occurredAt: fc.constant(null),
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

const underNewKeys = (accounts: ReconnectedAccount[]) =>
  accounts.map((account) => ({
    ...account,
    key: `new-${account.key}`,
    transactions: account.transactions.map((row) => ({ ...row, key: `new-${row.key}` })),
  }));

const open = (accounts: ReconnectedAccount[]) =>
  accounts.map((account) => ({ ...account, closed: false }));

const distinctive = [11, 12, 13].map((amountCentavos): ReconnectedTransaction => ({
  key: `distinctive-${String(amountCentavos)}`,
  type: "debit",
  amountCentavos,
  currency: "BRL",
  date: "2026-01-21",
  occurredAt: null,
  description: "ALUGUEL",
}));

const unique = (values: string[]) => new Set(values).size === values.length;

describe("matchReconnectedItem properties", () => {
  it("matches accounts and transactions one to one, with every overlap row accounted once", () => {
    fc.assert(
      fc.property(anyAccounts, anyAccounts, (before, after) => {
        const incoming = underNewKeys(after);
        const result = matchReconnectedItem(open(before), incoming, WINDOW_START);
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
            (row) => start !== undefined && row.date >= start,
          );
          const paired = match.transactions.map((pair) => pair.storedKey);
          expect(unique(paired)).toBe(true);
          expect(unique(match.transactions.map((pair) => pair.incomingKey))).toBe(true);
          expect(unique(match.missing)).toBe(true);
          for (const row of overlap) {
            expect(paired.includes(row.key) !== match.missing.includes(row.key)).toBe(true);
          }
          expect(match.missing.every((key) => overlap.some((row) => row.key === key))).toBe(true);
          expect(match.reconcileFrom <= (start ?? WINDOW_START)).toBe(true);
          for (const row of old?.transactions ?? []) {
            if (start !== undefined && row.date < start && !paired.includes(row.key)) {
              expect(row.date < match.reconcileFrom).toBe(true);
            }
          }
        }
      }),
    );
  });

  it("matches everything of an item against a copy of itself under new keys", () => {
    fc.assert(
      fc.property(anyAccounts, (quiet) => {
        const accounts = quiet.map((account, index) =>
          index === 0
            ? { ...account, transactions: [...account.transactions, ...distinctive] }
            : account,
        );
        const result = matchReconnectedItem(open(accounts), underNewKeys(accounts), WINDOW_START);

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
