import { describe, expect, it } from "vitest";

import {
  matchReconnectedItem,
  type ReconnectedAccount,
  type ReconnectedTransaction,
  type StoredReconnectedAccount,
} from "./reconnected-item";

const READ_SINCE = "2025-09-01";

let sequence = 0;

function row(
  date: string,
  amountCentavos = 1000,
  description = "COMPRA MERCADO",
  overrides: Partial<ReconnectedTransaction> = {},
): ReconnectedTransaction {
  sequence += 1;
  return {
    key: `tx-${String(sequence)}`,
    type: "debit",
    amountCentavos,
    currency: "BRL",
    date,
    description,
    ...overrides,
  };
}

function account(
  key: string,
  transactions: ReconnectedTransaction[] = [],
  overrides: Partial<ReconnectedAccount> = {},
): ReconnectedAccount {
  return {
    key,
    type: "checking",
    productType: null,
    name: "Conta corrente",
    currency: "BRL",
    balanceCentavos: 5000,
    holderDocumentHash: null,
    dueDate: null,
    acquisitionDate: null,
    transactions,
    ...overrides,
  };
}

function stored(
  key: string,
  transactions: ReconnectedTransaction[] = [],
  overrides: Partial<StoredReconnectedAccount> = {},
): StoredReconnectedAccount {
  return { ...account(key, transactions, overrides), closed: overrides.closed ?? false };
}

const renamed = (rows: ReconnectedTransaction[]) =>
  rows.map((each) => ({ ...each, key: `new-${each.key}` }));

const history = () => [
  row("2026-01-05", 100, "PADARIA"),
  row("2026-01-10", 200, "MERCADO"),
  row("2026-01-20", 300, "FARMACIA"),
  row("2026-01-22", 400, "LIVRARIA"),
];

function matched(result: ReturnType<typeof matchReconnectedItem>) {
  if (result.status !== "ok") {
    throw new Error("expected a match");
  }
  return result.accounts;
}

const pairsOf = (result: ReturnType<typeof matchReconnectedItem>) =>
  matched(result).map((each) => [each.storedKey, each.incomingKey]);

function transactionPairs(before: ReconnectedTransaction[], after: ReconnectedTransaction[]) {
  const anchors = [1, 2, 3, 4, 5, 6, 7, 8].map((day) =>
    row(`2025-12-0${String(day)}`, day, "ANCHOR"),
  );
  const [only] = matched(
    matchReconnectedItem(
      [stored("old", [...anchors, ...before])],
      [account("new", [...renamed(anchors), ...after])],
      READ_SINCE,
    ),
  );
  return (only?.transactions ?? [])
    .map((pair) => [pair.storedKey, pair.incomingKey])
    .filter(([key]) => !anchors.some((anchor) => anchor.key === key));
}

describe("matching transactions of one account", () => {
  it("keeps the pair of a row whose id the provider kept, whatever else changed", () => {
    const before = row("2026-01-05", 100, "PADARIA");
    const after = { ...before, amountCentavos: 999, description: "OUTRA" };

    expect(transactionPairs([before], [after])).toEqual([[before.key, before.key]]);
  });

  it("pairs identical same-day purchases in order", () => {
    const before = [
      row("2026-01-05", 450, "Café  Central"),
      row("2026-01-05", 450, "CAFE CENTRAL"),
    ];
    const after = renamed(before);

    expect(transactionPairs(before, after)).toEqual([
      [before[0]?.key, after[0]?.key],
      [before[1]?.key, after[1]?.key],
    ]);
  });

  it("pairs a rewritten description when the day and amount leave one on each side", () => {
    const before = row("2026-01-05", 100, "COMPRA 123");
    const after = row("2026-01-05", 100, "PADARIA DA ESQUINA");

    expect(transactionPairs([before], [after])).toEqual([[before.key, after.key]]);
  });

  it("leaves two rewritten rows of the same day and amount unmatched", () => {
    const before = [row("2026-01-05", 100, "AAA"), row("2026-01-05", 100, "BBB")];
    const after = [row("2026-01-05", 100, "CCC"), row("2026-01-05", 100, "DDD")];

    expect(transactionPairs(before, after)).toEqual([]);
  });

  it.each([
    ["2026-01-10", true],
    ["2026-01-11", false],
  ])("pairs a similar description redated to %s only within five days", (date, pairs) => {
    const before = row("2026-01-05", 100, "PIX JOAO SILVA");
    const after = row(date, 100, "PIX JOAO SILVA 99");

    expect(transactionPairs([before], [after])).toEqual(pairs ? [[before.key, after.key]] : []);
  });

  it("refuses a redated pair when two could be it", () => {
    const before = row("2026-01-05", 100, "PIX JOAO");
    const after = [row("2026-01-06", 100, "PIX JOAO"), row("2026-01-07", 100, "PIX JOAO")];

    expect(transactionPairs([before], after)).toEqual([]);
  });

  it.each([{ type: "credit" as const }, { currency: "USD" }, { amountCentavos: 101 }])(
    "never pairs rows that differ in %o",
    (difference) => {
      const before = row("2026-01-05", 100, "PADARIA");
      const after = row("2026-01-05", 100, "PADARIA", difference);

      expect(transactionPairs([before], [after])).toEqual([]);
    },
  );
});

describe("overlap, missing and reconcileFrom", () => {
  it("counts only rows after the new item's first day as missing", () => {
    const early = row("2026-01-04", 10, "ANTES");
    const firstDay = row("2026-01-05", 20, "PRIMEIRO DIA");
    const shared = history();
    const gone = row("2026-01-12", 30, "SUMIU");

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [early, firstDay, ...shared, gone])],
        [account("new", renamed(shared))],
        READ_SINCE,
      ),
    );

    expect(only?.missing).toEqual([gone.key]);
    expect(only?.reconcileFrom).toBe("2026-01-06");
  });

  it("leaves older rows alone when the bank returns fewer months than Feudo holds", () => {
    const older = [row("2025-10-01"), row("2025-11-01"), row("2025-12-01")];
    const recent = history();

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [...older, ...recent])],
        [account("new", renamed(recent))],
        READ_SINCE,
      ),
    );

    expect(only?.missing).toEqual([]);
    expect(only?.transactions).toHaveLength(4);
  });

  it("reconciles from the read start when the new item has no transaction", () => {
    const [only] = matched(matchReconnectedItem([stored("old")], [account("new")], READ_SINCE));

    expect(only).toMatchObject({ reconcileFrom: READ_SINCE, missing: [], transactions: [] });
  });
});

describe("matching accounts", () => {
  it("tells two cards of the same name apart by their transactions", () => {
    const card = { type: "credit_card" as const, name: "Cartão" };
    const first = history();
    const second = [row("2026-01-05", 7000, "HOTEL"), row("2026-01-09", 8000, "VOO")];

    const result = matchReconnectedItem(
      [stored("old-1", first, card), stored("old-2", second, card)],
      [account("new-2", renamed(second), card), account("new-1", renamed(first), card)],
      READ_SINCE,
    );

    expect(pairsOf(result)).toEqual([
      ["old-1", "new-1"],
      ["old-2", "new-2"],
    ]);
  });

  it("refuses another bank whose account has the same name", () => {
    const other = [row("2026-01-05", 111, "A"), row("2026-01-15", 222, "B")];

    expect(
      matchReconnectedItem([stored("old", history())], [account("new", other)], READ_SINCE),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses when nothing matches", () => {
    expect(
      matchReconnectedItem(
        [stored("old", [], { name: "Poupança" })],
        [account("new", [], { name: "Outra" })],
        READ_SINCE,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("matches below full agreement from seven rows in ten and not under it", () => {
    const rows = Array.from({ length: 11 }, (_, index) =>
      row(`2026-02-${String(index + 1).padStart(2, "0")}`, 100 + index, "LOJA"),
    );
    const keeping = (count: number) => [
      account("new", [
        ...renamed(rows.slice(0, count + 1)),
        ...rows.slice(count + 1).map((each) => row(each.date, each.amountCentavos + 5000, "X")),
      ]),
    ];

    expect(matchReconnectedItem([stored("old", rows)], keeping(7), READ_SINCE).status).toBe("ok");
    expect(matchReconnectedItem([stored("old", rows)], keeping(6), READ_SINCE).status).toBe(
      "different_accounts",
    );
  });

  it("matches accounts without transactions by their attributes, balance first", () => {
    const cdb = { type: "investment" as const, name: "CDB", productType: "CDB" };

    const result = matchReconnectedItem(
      [
        stored("old-small", [], { ...cdb, balanceCentavos: 100 }),
        stored("old-big", [], { ...cdb, balanceCentavos: 900 }),
      ],
      [
        account("new-big", [], { ...cdb, balanceCentavos: 900 }),
        account("new-small", [], { ...cdb, balanceCentavos: 100 }),
      ],
      READ_SINCE,
    );

    expect(pairsOf(result)).toEqual([
      ["old-small", "new-small"],
      ["old-big", "new-big"],
    ]);
  });

  it("matches a position whose balance moved when its attributes are unique", () => {
    const cdb = { type: "investment" as const, name: "CDB", dueDate: "2030-01-01" };

    const result = matchReconnectedItem(
      [stored("old", [], { ...cdb, balanceCentavos: 100 })],
      [account("new", [], { ...cdb, balanceCentavos: 150 })],
      READ_SINCE,
    );

    expect(pairsOf(result)).toEqual([["old", "new"]]);
  });

  it.each([
    { type: "savings" as const },
    { currency: "USD" },
    { holderDocumentHash: "other" },
    { productType: "other" },
    { dueDate: "2031-01-01" },
    { acquisitionDate: "2020-01-01" },
  ])("never matches by attributes accounts that differ in %o", (difference) => {
    expect(
      matchReconnectedItem(
        [stored("old", [], { holderDocumentHash: "mine" })],
        [account("new", [], { holderDocumentHash: "mine", ...difference })],
        READ_SINCE,
      ).status,
    ).toBe("different_accounts");
  });

  it("does not let an account still loading take one that has rows", () => {
    expect(
      matchReconnectedItem(
        [stored("old", history()), stored("old-savings", [], { type: "savings" })],
        [account("new"), account("new-savings", [], { type: "savings" })],
        READ_SINCE,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses when an open account with rows would sit beside an unmatched one of its type", () => {
    const second = [row("2026-01-07", 7000, "HOTEL"), row("2026-01-09", 8000, "VOO")];
    const first = history();

    expect(
      matchReconnectedItem(
        [stored("old-1", first), stored("old-2", second)],
        [account("new-1", renamed(first)), account("new-x", [], { name: "Outra" })],
        READ_SINCE,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("lets a closed account stay unmatched and a new one of another type appear", () => {
    const first = history();

    const result = matchReconnectedItem(
      [
        stored("old-1", first),
        stored("old-closed", [row("2026-01-02", 5, "X")], { closed: true, name: "Antiga" }),
      ],
      [account("new-1", renamed(first)), account("new-2", [], { name: "Nova" })],
      READ_SINCE,
    );

    expect(pairsOf(result)).toEqual([["old-1", "new-1"]]);
  });

  it("keeps an account whose id the provider kept", () => {
    const result = matchReconnectedItem(
      [stored("kept", [], { name: "Antes" })],
      [account("kept", [], { name: "Depois" })],
      READ_SINCE,
    );

    expect(pairsOf(result)).toEqual([["kept", "kept"]]);
  });
});
