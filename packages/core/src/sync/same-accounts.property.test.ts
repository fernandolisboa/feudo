import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { StoredReconnectedAccount } from "./account-evidence";
import { findSameAccounts } from "./same-accounts";

const rowArbitrary = fc.record({
  type: fc.constantFrom("debit" as const, "credit" as const),
  amountCentavos: fc.integer({ min: 1, max: 4 }),
  currency: fc.constant("BRL"),
  date: fc.integer({ min: 1, max: 20 }).map((day) => `2026-01-${String(day).padStart(2, "0")}`),
  occurredAt: fc.constant(null),
  description: fc.constantFrom("PADARIA", "MERCADO", "PIX JOAO", ""),
});

// Three amounts no other row has, since one amount repeated proves nothing.
const distinctive = [5, 6, 7].map((amountCentavos) => ({
  type: "debit" as const,
  amountCentavos,
  currency: "BRL",
  date: "2026-01-10",
  occurredAt: null,
  description: "LIVRARIA",
}));

const accountsArbitrary = (always: typeof distinctive) =>
  fc
    .array(fc.array(rowArbitrary, { maxLength: 10 }), {
      minLength: 1,
      maxLength: 3,
    })
    .map((lists) =>
      lists.map((list, index): StoredReconnectedAccount => ({
        key: `account-${String(index)}`,
        type: "checking",
        productType: null,
        name: "Conta corrente",
        currency: "BRL",
        balanceCentavos: 0,
        holderDocumentHash: null,
        dueDate: null,
        acquisitionDate: null,
        closed: false,
        transactions: [...always, ...list].map((each, row) => ({
          ...each,
          key: `${String(index)}-${String(row)}`,
        })),
      })),
    );

const shuffled = <Item>(items: readonly Item[]) =>
  fc.shuffledSubarray([...items], { minLength: items.length, maxLength: items.length });

const remade = (accounts: StoredReconnectedAccount[]) =>
  shuffled(
    accounts.map((account) => ({
      ...account,
      key: `new-${account.key}`,
      transactions: account.transactions.map((row) => ({ ...row, key: `new-${row.key}` })),
    })),
  );

describe("findSameAccounts properties", () => {
  it("finds every account of a remade item, under new ids and any order", () => {
    fc.assert(
      fc.property(
        accountsArbitrary(distinctive).chain((accounts) =>
          fc.tuple(fc.constant(accounts), shuffled(accounts), remade(accounts)),
        ),
        ([, stored, incoming]) => {
          const pairs = findSameAccounts(stored, incoming);

          expect(pairs.map((pair) => pair.evidence)).toEqual(stored.map(() => "proven"));
          expect(new Set(pairs.map((pair) => pair.storedKey)).size).toBe(stored.length);
          expect(new Set(pairs.map((pair) => pair.incomingKey)).size).toBe(stored.length);
        },
      ),
    );
  });

  it("never says proven of accounts whose amounts never meet", () => {
    fc.assert(
      fc.property(accountsArbitrary([]), accountsArbitrary([]), (stored, other) => {
        const incoming = other.map((account) => ({
          ...account,
          transactions: account.transactions.map((row) => ({
            ...row,
            key: `new-${row.key}`,
            amountCentavos: row.amountCentavos + 1000,
          })),
        }));

        expect(findSameAccounts(stored, incoming).some((pair) => pair.evidence === "proven")).toBe(
          false,
        );
      }),
    );
  });

  it("never says proven of accounts that only share one repeated amount", () => {
    fc.assert(
      fc.property(accountsArbitrary([]), accountsArbitrary([]), (stored, other) => {
        const oneAmount = (account: StoredReconnectedAccount) => ({
          ...account,
          transactions: account.transactions.map((row) => ({ ...row, amountCentavos: 50000 })),
        });
        const incoming = other.map((account) => ({ ...account, key: `new-${account.key}` }));

        expect(
          findSameAccounts(stored.map(oneAmount), incoming.map(oneAmount)).some(
            (pair) => pair.evidence === "proven",
          ),
        ).toBe(false);
      }),
    );
  });

  it("is no evidence at all between same-named empty accounts with no balance", () => {
    fc.assert(
      fc.property(accountsArbitrary([]), accountsArbitrary([]), (stored, incoming) => {
        const empty = (account: StoredReconnectedAccount) => ({ ...account, transactions: [] });

        expect(findSameAccounts(stored.map(empty), incoming.map(empty))).toEqual([]);
      }),
    );
  });
});
