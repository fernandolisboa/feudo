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
    occurredAt: null,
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

    expect(evidenceOf([account("old", rows)], [incoming])).toEqual([["old", "new", "proven"]]);
  });

  it("ignores the holder for rows, since a joint account carries either one", () => {
    const rows = history();
    const incoming = account("new", newIds(rows), { holderDocumentHash: "b" });

    expect(evidenceOf([account("old", rows, { holderDocumentHash: "a" })], [incoming])).toEqual([
      ["old", "new", "proven"],
    ]);
  });

  it("finds a closed account by its rows", () => {
    const rows = history();

    expect(
      evidenceOf([account("old", rows, { closed: true })], [account("new", newIds(rows))]),
    ).toEqual([["old", "new", "proven"]]);
  });

  it("prefers an open account to a closed one holding the same rows", () => {
    const rows = history();

    expect(
      evidenceOf(
        [account("closed", rows, { closed: true }), account("open", rows.slice(1))],
        [account("new", newIds(rows))],
      ),
    ).toEqual([["open", "new", "proven"]]);
  });

  it("needs most of the stored rows from the incoming first day on", () => {
    const rows = [...history(), row("2026-01-23", 500), row("2026-01-24", 600)];
    const incoming = account("new", newIds(rows.slice(0, 3)).concat(row("2026-01-25", 7)));

    expect(evidenceOf([account("old", rows)], [incoming])).toEqual([]);
  });

  it("takes one or two shared rows only as attributes evidence", () => {
    const rows = history().slice(0, 2);

    expect(evidenceOf([account("old", rows)], [account("new", newIds(rows))])).toEqual([
      ["old", "new", "possible"],
    ]);
  });

  it("takes the same non-zero balance and attributes as weak evidence", () => {
    const held = account("old", [], { balanceCentavos: 500 });

    expect(evidenceOf([held], [account("new", [], { balanceCentavos: 500 })])).toEqual([
      ["old", "new", "possible"],
    ]);
  });

  it("takes a dated investment as weak evidence whatever its balance", () => {
    const dated = { type: "investment" as const, name: "CDB", dueDate: "2027-01-01" };

    expect(
      evidenceOf(
        [account("old", [], { ...dated, balanceCentavos: 1 })],
        [account("new", [], { ...dated, balanceCentavos: 2 })],
      ),
    ).toEqual([["old", "new", "possible"]]);
  });

  it.each([
    [100_000, 100_900, 1],
    [100_000, 102_000, 0],
    [0, 0, 0],
  ])("takes an undated investment at %i and %i as %i pairs", (first, second, pairs) => {
    const fund = { type: "investment" as const, name: "FUNDO DI" };

    expect(
      findSameAccounts(
        [account("old", [], { ...fund, balanceCentavos: first })],
        [account("new", [], { ...fund, balanceCentavos: second })],
      ),
    ).toHaveLength(pairs);
  });

  it("pairs each of two look-alike investments with the copy whose balance is closest", () => {
    const dated = { type: "investment" as const, name: "CDB", dueDate: "2027-01-01" };
    const at = (key: string, balanceCentavos: number) =>
      account(key, [], { ...dated, balanceCentavos });

    expect(
      evidenceOf(
        [at("small", 100_000), at("large", 500_000)],
        [at("large-copy", 500_400), at("small-copy", 100_100)],
      ),
    ).toEqual([
      ["small", "small-copy", "possible"],
      ["large", "large-copy", "possible"],
    ]);
  });

  it("says nothing about two same-named empty accounts with no balance", () => {
    expect(evidenceOf([account("old")], [account("new")])).toEqual([]);
  });

  it("asks about a joint account with little history, whoever holds each copy", () => {
    const deposit = row("2026-01-05", 500_000, "DEPOSITO INICIAL");
    const joint = { name: "Conta conjunta", balanceCentavos: 500_000 };

    expect(
      evidenceOf(
        [account("old", [deposit], { ...joint, holderDocumentHash: "a" })],
        [account("new", newIds([deposit]), { ...joint, holderDocumentHash: "b" })],
      ),
    ).toEqual([["old", "new", "possible"]]);
  });

  it("asks about the same balance and a shared row under another name", () => {
    const deposit = row("2026-01-05", 500, "DEPOSITO INICIAL");
    const balance = { balanceCentavos: 500 };
    const renamed = { ...balance, name: "Conta conjunta" };

    expect(
      evidenceOf(
        [account("old", [deposit], balance)],
        [account("new", newIds([deposit]), renamed)],
      ),
    ).toEqual([["old", "new", "possible"]]);
    expect(evidenceOf([account("old", [], balance)], [account("new", [], renamed)])).toEqual([]);
  });

  it("gives no weak evidence against a closed account or other rows", () => {
    const balance = { balanceCentavos: 500 };
    const incoming = account("new", [row("2026-01-07", 9)], balance);

    for (const held of [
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
    ).toEqual([["real", "new", "proven"]]);
  });

  it("leaves out the pairs known to be different accounts", () => {
    const rows = history();
    const stored = [account("old", rows), account("other", rows)];

    expect(
      findSameAccounts(stored, [account("new", newIds(rows))], (key) => key === "old"),
    ).toEqual([{ storedKey: "other", incomingKey: "new", evidence: "proven" }]);
  });
});

describe("deposits two different accounts receive alike", () => {
  const monthly = (description: string, amounts: number[] = [50_000]) =>
    amounts.flatMap((amount) =>
      ["01", "02", "03", "04", "05", "06"].map((month) =>
        row(`2026-${month}-05`, amount, description),
      ),
    );

  it("are not the same account when one amount repeats", () => {
    const stored = account("old", [...monthly("TED RECEBIDA"), row("2026-03-10", 8990)], {
      name: "Conta",
      balanceCentavos: 321_040,
    });
    const incoming = account("new", monthly("PIX PROGRAMADO"), {
      name: "Conta digital",
      balanceCentavos: 300_000,
    });

    expect(evidenceOf([stored], [incoming])).toEqual([]);
  });

  it("are not proof even with the same words", () => {
    const rows = monthly("PIX RECEBIDO");

    expect(
      evidenceOf(
        [account("old", rows)],
        [account("new", newIds(rows), { name: "Conta digital", balanceCentavos: 1 })],
      ),
    ).toEqual([]);
  });

  it("are not the same account when the times differ", () => {
    const at = (rows: ReconnectedTransaction[], time: string) =>
      rows.map((each) => ({ ...each, occurredAt: new Date(`${each.date}T${time}Z`) }));
    const rows = monthly("PIX RECEBIDO", [100, 200, 300]);

    expect(
      evidenceOf(
        [account("old", at(rows, "12:10:15"))],
        [account("new", at(newIds(rows), "12:47:02"))],
      ),
    ).toEqual([]);
    expect(
      evidenceOf(
        [account("old", at(rows, "12:10:15"))],
        [account("new", at(newIds(rows), "15:10:15"))],
      ),
    ).toEqual([["old", "new", "proven"]]);
  });

  it("are not the same account when either side has much the other lacks", () => {
    const shared = history();
    const busy = [
      ...newIds(shared),
      ...["06", "07", "08", "09", "11"].map((day) => row(`2026-01-${day}`, Number(day), "UBER")),
    ];

    expect(evidenceOf([account("old", shared)], [account("new", busy)])).toEqual([]);
    expect(evidenceOf([account("old", busy)], [account("new", shared)])).toEqual([]);
  });
});

describe("the same movement seen twice", () => {
  const at = (each: ReconnectedTransaction, instant: string, description: string) => ({
    ...each,
    key: `at-${each.key}`,
    occurredAt: new Date(instant),
    description,
  });

  it("is proven by two rows of the same second at different times, whatever they say", () => {
    const rows = [row("2026-01-05", 500), row("2026-01-09", 500)];
    const [first, second] = ["2026-01-05T12:10:15Z", "2026-01-09T18:22:41Z"];
    const side = (words: string) =>
      rows.map((each, index) => at(each, index === 0 ? first : second, words));

    expect(
      evidenceOf([account("old", side("TED"))], [account("new", side("PIX"), { name: "Outra" })]),
    ).toEqual([["old", "new", "proven"]]);
  });

  it("is not proven by an order that runs every month at the same second", () => {
    const rows = [row("2026-01-05", 500), row("2026-02-05", 500), row("2026-03-05", 500)];
    const side = (words: string) => rows.map((each) => at(each, `${each.date}T03:00:05Z`, words));

    expect(
      evidenceOf([account("old", side("TED"))], [account("new", side("PIX"), { name: "Outra" })]),
    ).toEqual([]);
  });

  it("does not count against either copy the days the other has not read yet", () => {
    const rows = history();
    const later = ["23", "24", "25", "26"].map((day) => row(`2026-01-${day}`, Number(day), "UBER"));
    const earlier = ["01", "02", "03", "04"].map((day) => row(`2025-12-${day}`, 9, "UBER"));

    expect(
      evidenceOf(
        [account("old", [...earlier, ...rows])],
        [account("new", [...newIds(rows), ...later])],
      ),
    ).toEqual([["old", "new", "proven"]]);
  });
});
