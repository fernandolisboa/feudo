import { describe, expect, it } from "vitest";

import type {
  ReconnectedAccount,
  ReconnectedTransaction,
  StoredReconnectedAccount,
} from "./account-evidence";
import { findSameAccounts } from "./same-accounts";

let sequence = 0;

function row(date: string, amountCentavos: number, description = "COMPRA"): ReconnectedTransaction {
  sequence += 1;
  return {
    key: `tx-${String(sequence)}`,
    type: "debit",
    amountCentavos,
    currency: "BRL",
    date,
    description,
  };
}

function account(
  key: string,
  transactions: ReconnectedTransaction[] = [],
  overrides: Partial<StoredReconnectedAccount> = {},
): StoredReconnectedAccount {
  return {
    key,
    type: "checking",
    productType: null,
    name: "Conta corrente",
    currency: "BRL",
    balanceCentavos: 0,
    holderDocumentHash: null,
    dueDate: null,
    acquisitionDate: null,
    closed: false,
    transactions,
    ...overrides,
  };
}

const history = () => [
  row("2026-01-05", 100, "PADARIA"),
  row("2026-01-10", 200, "MERCADO"),
  row("2026-01-20", 300, "FARMACIA"),
  row("2026-01-22", 400, "LIVRARIA"),
];

const newIds = (rows: ReconnectedTransaction[]): ReconnectedTransaction[] =>
  rows.map((each) => ({ ...each, key: `new-${each.key}` }));

const evidenceOf = (stored: StoredReconnectedAccount[], incoming: ReconnectedAccount[]) =>
  findSameAccounts(stored, incoming).map(({ storedKey, incomingKey, evidence }) => [
    storedKey,
    incomingKey,
    evidence,
  ]);

describe("findSameAccounts", () => {
  it("finds an account by its rows under new ids, whatever its name and balance", () => {
    const rows = history();
    const incoming = account("new", newIds(rows), { name: "Outra", balanceCentavos: 9 });

    expect(evidenceOf([account("old", rows)], [incoming])).toEqual([["old", "new", "rows"]]);
  });

  it("ignores the holder for rows, since a joint account carries either one", () => {
    const rows = history();
    const incoming = account("new", newIds(rows), { holderDocumentHash: "b" });

    expect(evidenceOf([account("old", rows, { holderDocumentHash: "a" })], [incoming])).toEqual([
      ["old", "new", "rows"],
    ]);
  });

  it("finds a closed account by its rows", () => {
    const rows = history();

    expect(
      evidenceOf([account("old", rows, { closed: true })], [account("new", newIds(rows))]),
    ).toEqual([["old", "new", "rows"]]);
  });

  it("prefers an open account to a closed one holding the same rows", () => {
    const rows = history();

    expect(
      evidenceOf(
        [account("closed", rows, { closed: true }), account("open", rows.slice(1))],
        [account("new", newIds(rows))],
      ),
    ).toEqual([["open", "new", "rows"]]);
  });

  it("needs most of the stored rows from the incoming first day on", () => {
    const rows = [...history(), row("2026-01-23", 500), row("2026-01-24", 600)];
    const incoming = account("new", newIds(rows.slice(0, 3)).concat(row("2026-01-25", 7)));

    expect(evidenceOf([account("old", rows)], [incoming])).toEqual([]);
  });

  it("takes one or two shared rows only as attributes evidence", () => {
    const rows = history().slice(0, 2);

    expect(evidenceOf([account("old", rows)], [account("new", newIds(rows))])).toEqual([
      ["old", "new", "attributes"],
    ]);
  });

  it("takes the same non-zero balance and attributes as weak evidence", () => {
    const held = account("old", [], { balanceCentavos: 500 });

    expect(evidenceOf([held], [account("new", [], { balanceCentavos: 500 })])).toEqual([
      ["old", "new", "attributes"],
    ]);
  });

  it("takes a dated investment as weak evidence whatever its balance", () => {
    const dated = { type: "investment" as const, name: "CDB", dueDate: "2027-01-01" };

    expect(
      evidenceOf(
        [account("old", [], { ...dated, balanceCentavos: 1 })],
        [account("new", [], { ...dated, balanceCentavos: 2 })],
      ),
    ).toEqual([["old", "new", "attributes"]]);
  });

  it("says nothing about two same-named empty accounts with no balance", () => {
    expect(evidenceOf([account("old")], [account("new")])).toEqual([]);
  });

  it("gives no weak evidence against another holder, a closed account or other rows", () => {
    const balance = { balanceCentavos: 500 };
    const incoming = account("new", [row("2026-01-07", 9)], {
      ...balance,
      holderDocumentHash: "b",
    });

    for (const held of [
      account("old", [], { ...balance, holderDocumentHash: "a" }),
      account("old", [], { ...balance, closed: true }),
      account("old", history(), balance),
    ]) {
      expect(evidenceOf([held], [incoming])).toEqual([]);
    }
  });

  it("pairs one to one, the rows first", () => {
    const rows = history();
    const balance = { balanceCentavos: 500 };

    expect(
      evidenceOf(
        [account("twin", [], balance), account("real", rows, balance)],
        [account("new", newIds(rows), balance)],
      ),
    ).toEqual([["real", "new", "rows"]]);
  });
});
