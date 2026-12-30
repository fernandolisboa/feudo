import { describe, expect, it } from "vitest";

import {
  matchReconnectedItem,
  type ReconnectedAccount,
  type ReconnectedTransaction,
  type StoredReconnectedAccount,
} from "./reconnected-item";

const WINDOW_START = "2025-09-01";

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
    occurredAt: null,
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
      WINDOW_START,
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

  it("pairs rewritten rows of the same day and amount in order when both sides have as many", () => {
    const before = [row("2026-01-05", 100, "AAA"), row("2026-01-05", 100, "BBB")];
    const after = [row("2026-01-05", 100, "CCC"), row("2026-01-05", 100, "DDD")];

    expect(transactionPairs(before, after)).toEqual([
      [before[0]?.key, after[0]?.key],
      [before[1]?.key, after[1]?.key],
    ]);
  });

  it("gives each of two same-day transfers of one amount to its own person, whatever the order", () => {
    const before = [row("2026-01-05", 5000, "PIX JOAO"), row("2026-01-05", 5000, "PIX MARIA")];
    const maria = row("2026-01-05", 5000, "PIX MARIA SOUZA");
    const joao = row("2026-01-05", 5000, "PIX JOAO SILVA");

    expect(transactionPairs(before, [maria, joao])).toEqual([
      [before[0]?.key, joao.key],
      [before[1]?.key, maria.key],
    ]);
  });

  it("leaves rewritten rows of the same day and amount unmatched when the sides differ", () => {
    const before = [row("2026-01-05", 100, "AAA"), row("2026-01-05", 100, "BBB")];

    expect(transactionPairs(before, [row("2026-01-05", 100, "CCC")])).toEqual([]);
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
  it("counts every unmatched row from the new item's first day on as missing", () => {
    const early = row("2026-01-04", 10, "ANTES");
    const firstDay = row("2026-01-05", 20, "PRIMEIRO DIA");
    const shared = [...history(), row("2026-01-25", 500, "CINEMA")];
    const gone = row("2026-01-12", 30, "SUMIU");

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [early, firstDay, ...shared, gone])],
        [account("new", renamed(shared))],
        WINDOW_START,
      ),
    );

    expect(only?.missing).toEqual([firstDay.key, gone.key]);
    expect(only?.reconcileFrom).toBe("2026-01-05");
  });

  it("leaves older rows alone when the bank returns fewer months than Feudo holds", () => {
    const older = [row("2025-10-01"), row("2025-11-01"), row("2025-12-01")];
    const recent = history();

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [...older, ...recent])],
        [account("new", renamed(recent))],
        WINDOW_START,
      ),
    );

    expect(only?.missing).toEqual([]);
    expect(only?.transactions).toHaveLength(4);
    expect(only?.reconcileFrom).toBe("2025-12-02");
  });

  it("reconciles from the window start when nothing older than the new item is left over", () => {
    const shared = history();

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", shared)],
        [account("new", renamed(shared))],
        WINDOW_START,
      ),
    );

    expect(only?.reconcileFrom).toBe(WINDOW_START);
  });

  it("does not count a matched row dated before the new item's first day", () => {
    const early = row("2026-01-03", 100, "PIX JOAO SILVA");
    const shared = history();

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [early, ...shared])],
        [account("new", [...renamed(shared), row("2026-01-06", 100, "PIX JOAO SILVA")])],
        WINDOW_START,
      ),
    );

    expect(only?.transactions).toHaveLength(5);
    expect(only?.reconcileFrom).toBe(WINDOW_START);
  });

  it("reconciles from the window start when neither side has a transaction", () => {
    const [only] = matched(matchReconnectedItem([stored("old")], [account("new")], WINDOW_START));

    expect(only).toMatchObject({ reconcileFrom: WINDOW_START, missing: [], transactions: [] });
  });

  it("keeps the window start for a card without rows whose new item lists a first purchase", () => {
    const [only] = matched(
      matchReconnectedItem(
        [stored("old", [], { type: "credit_card" })],
        [account("new", [row("2026-12-28")], { type: "credit_card" })],
        WINDOW_START,
      ),
    );

    expect(only).toMatchObject({ reconcileFrom: WINDOW_START, missing: [] });
  });
});

describe("how much proves the item", () => {
  const card = { type: "credit_card" as const, name: "Cartão" };

  it("accepts one account whose single row comes back identical", () => {
    const only = [row("2026-12-27")];

    expect(
      pairsOf(
        matchReconnectedItem([stored("old", only)], [account("new", renamed(only))], WINDOW_START),
      ),
    ).toEqual([["old", "new"]]);
  });

  it("accepts a new item that lists only the newest of three days", () => {
    const rows = [row("2026-12-01", 1), row("2026-12-10", 2), row("2026-12-27", 3)];

    const [only] = matched(
      matchReconnectedItem(
        [stored("old", rows)],
        [account("new", renamed(rows.slice(2)))],
        WINDOW_START,
      ),
    );

    expect(only).toMatchObject({ reconcileFrom: "2026-12-11", missing: [] });
  });

  it("asks for the same attributes when fewer than three rows matched", () => {
    const rows = [row("2026-12-27", 1), row("2026-12-28", 2)];

    expect(
      matchReconnectedItem(
        [stored("old", rows)],
        [account("new", renamed(rows), { name: "Outra" })],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("does not ask for them when three rows matched", () => {
    const rows = history().slice(0, 3);

    expect(
      matchReconnectedItem(
        [stored("old", rows)],
        [account("new", renamed(rows), { name: "Outra" })],
        WINDOW_START,
      ).status,
    ).toBe("ok");
  });

  it("lets another account's proof carry a card whose only row changed amount", () => {
    const checking = history();
    const bought = row("2026-12-27", 10_000, "HOTEL");

    const result = matchReconnectedItem(
      [stored("old", checking), stored("old-card", [bought], card)],
      [
        account("new", renamed(checking)),
        account("new-card", [row("2026-12-27", 10_150, "HOTEL")], card),
      ],
      WINDOW_START,
    );

    expect(matched(result)[1]).toMatchObject({ incomingKey: "new-card", missing: [bought.key] });
  });

  it("refuses a same-named card whose first row is another purchase, the old card gone", () => {
    const checking = history();
    const old = [row("2026-12-21", 100, "POSTO"), row("2026-12-22", 200, "CINEMA")];

    expect(
      matchReconnectedItem(
        [stored("old", checking), stored("old-card", old, card)],
        [
          account("new", renamed(checking)),
          account("new-card", [row("2026-12-20", 300, "LIVRARIA")], card),
        ],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it.each([
    ["more than five days away", row("2026-12-21", 101, "HOTEL")],
    ["of the other direction", row("2026-12-27", 101, "HOTEL", { type: "credit" })],
    ["in another currency", row("2026-12-27", 101, "HOTEL", { currency: "USD" })],
  ])("does not take a row %s for a revision of the unmatched one", (_label, listed) => {
    const checking = history();

    expect(
      matchReconnectedItem(
        [stored("old", checking), stored("old-card", [row("2026-12-27", 100, "HOTEL")], card)],
        [
          account("new", renamed(checking)),
          account("new-card", [row("2026-12-20", 7, "OUTRA"), listed], card),
        ],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses one account whose only row differs, under the same name", () => {
    expect(
      matchReconnectedItem(
        [stored("old", [row("2026-12-27", 100, "A")])],
        [account("new", [row("2026-12-27", 200, "B")])],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("still refuses an account with one row whose new one lists nothing", () => {
    const checking = history();

    expect(
      matchReconnectedItem(
        [stored("old", checking), stored("old-card", [row("2026-12-27")], card)],
        [account("new", renamed(checking)), account("new-card", [], card)],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses another broker that holds one of the same positions", () => {
    const investment = { type: "investment" as const, productType: "CDB" };

    expect(
      matchReconnectedItem(
        [
          stored("old-treasury", [], { ...investment, name: "Tesouro", balanceCentavos: 100 }),
          stored("old-cdb", [], { ...investment, name: "CDB Banco X" }),
        ],
        [
          account("new-treasury", [], { ...investment, name: "Tesouro", balanceCentavos: 900 }),
          account("new-checking", [row("2026-12-27")]),
          account("new-card", [row("2026-12-27")], card),
        ],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses without proof while an account that is not an investment is left over", () => {
    expect(
      matchReconnectedItem(
        [stored("old")],
        [account("new"), account("new-card", [], card)],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it("takes an unproven item with a new investment beside it", () => {
    expect(
      pairsOf(
        matchReconnectedItem(
          [stored("old")],
          [account("new"), account("new-cdb", [], { type: "investment", name: "CDB" })],
          WINDOW_START,
        ),
      ),
    ).toEqual([["old", "new"]]);
  });
});

describe("identical investments", () => {
  const cdb = { type: "investment" as const, name: "CDB", productType: "CDB" };
  const held = () => [
    stored("old-small", [], { ...cdb, balanceCentavos: 100 }),
    stored("old-big", [], { ...cdb, balanceCentavos: 900 }),
  ];

  it("pairs as many as there are, in order of balance, when the balances moved", () => {
    const result = matchReconnectedItem(
      held(),
      [
        account("new-big", [], { ...cdb, balanceCentavos: 910 }),
        account("new-small", [], { ...cdb, balanceCentavos: 110 }),
      ],
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([
      ["old-small", "new-small"],
      ["old-big", "new-big"],
    ]);
  });

  it("still pairs an unchanged balance unique on both sides when the numbers differ", () => {
    const checking = history();

    const result = matchReconnectedItem(
      [stored("old", checking), ...held()],
      [account("new", renamed(checking)), account("new-big", [], { ...cdb, balanceCentavos: 900 })],
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([
      ["old", "new"],
      ["old-big", "new-big"],
    ]);
  });

  it("leaves them apart when the numbers differ", () => {
    const checking = history();

    const result = matchReconnectedItem(
      [stored("old", checking), ...held()],
      [account("new", renamed(checking)), account("new-cdb", [], { ...cdb, balanceCentavos: 500 })],
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([["old", "new"]]);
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
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([
      ["old-1", "new-1"],
      ["old-2", "new-2"],
    ]);
  });

  it("refuses another bank whose account has the same name", () => {
    const other = [row("2026-01-05", 111, "A"), row("2026-01-15", 222, "B")];

    expect(
      matchReconnectedItem([stored("old", history())], [account("new", other)], WINDOW_START),
    ).toEqual({ status: "different_accounts" });
  });

  it("refuses when nothing matches", () => {
    expect(
      matchReconnectedItem(
        [stored("old", [], { name: "Poupança" })],
        [account("new", [], { name: "Outra" })],
        WINDOW_START,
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

    expect(matchReconnectedItem([stored("old", rows)], keeping(7), WINDOW_START).status).toBe("ok");
    expect(matchReconnectedItem([stored("old", rows)], keeping(6), WINDOW_START).status).toBe(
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
      WINDOW_START,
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
      WINDOW_START,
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
        WINDOW_START,
      ).status,
    ).toBe("different_accounts");
  });

  it("does not let an account still loading take one that has rows", () => {
    expect(
      matchReconnectedItem(
        [stored("old", history()), stored("old-savings", [], { type: "savings" })],
        [account("new"), account("new-savings", [], { type: "savings" })],
        WINDOW_START,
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
        WINDOW_START,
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
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([["old-1", "new-1"]]);
  });

  it("refuses when a closed account would be reopened in place of an open one with rows", () => {
    const first = history();
    const second = [row("2026-01-07", 7000, "HOTEL"), row("2026-01-09", 8000, "VOO")];

    expect(
      matchReconnectedItem(
        [stored("old-closed", first, { closed: true }), stored("old-open", second)],
        [account("new", renamed(first))],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it.each([
    ["refuses a closed card that would arrive again as a new one", 1, "different_accounts"],
    ["reopens a closed card whose rows agree", 2, "ok"],
  ])("%s", (_, listed, status) => {
    const card = { type: "credit_card" as const, name: "Cartão" };
    const checking = history();
    const bought = [row("2026-01-05", 7000, "POSTO"), row("2026-01-09", 8000, "CINEMA")];

    const result = matchReconnectedItem(
      [stored("old", checking), stored("old-card", bought, { ...card, closed: true })],
      [
        account("new", renamed(checking)),
        account("new-card", renamed(bought.slice(0, listed)), card),
      ],
      WINDOW_START,
    );

    expect(result.status).toBe(status);
  });

  it("leaves out an open account with rows that the new item no longer lists", () => {
    const first = history();

    const result = matchReconnectedItem(
      [stored("old", first), stored("old-gone", [row("2026-01-07", 7000, "HOTEL")])],
      [account("new", renamed(first))],
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([["old", "new"]]);
  });

  it("keeps an account whose id the provider kept", () => {
    const result = matchReconnectedItem(
      [stored("kept", [], { name: "Antes" })],
      [account("kept", [], { name: "Depois" })],
      WINDOW_START,
    );

    expect(pairsOf(result)).toEqual([["kept", "kept"]]);
  });

  it("refuses another bank that receives the same deposit every month", () => {
    const monthly = (description: string) =>
      ["01", "02", "03", "04"].map((month) => row(`2026-${month}-05`, 50_000, description));

    for (const overrides of [{}, { name: "Conta digital" }, { balanceCentavos: 1 }]) {
      expect(
        matchReconnectedItem(
          [stored("old", monthly("PIX RECEBIDO"))],
          [account("new", monthly("PIX RECEBIDO"), overrides)],
          WINDOW_START,
        ),
      ).toEqual({ status: "different_accounts" });
    }
    expect(
      matchReconnectedItem(
        [stored("old", monthly("TED"))],
        [account("new", monthly("PIX"))],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });

  it.each([
    ["one row and the same money", 500, [500], "ok"],
    ["one row and no money", 0, [500], "different_accounts"],
    ["two rows of one amount", 500, [500, 500], "different_accounts"],
    ["two amounts and no money", 0, [500, 700], "ok"],
  ] as const)("tells a quiet account by %s", (_case, balanceCentavos, amounts, status) => {
    const rows = amounts.map((amount, index) =>
      row(`2026-01-0${String(index + 1)}`, amount, "PIX RECEBIDO"),
    );

    expect(
      matchReconnectedItem(
        [stored("old", rows, { balanceCentavos })],
        [account("new", renamed(rows), { balanceCentavos })],
        WINDOW_START,
      ).status,
    ).toBe(status);
  });

  it("refuses an account whose new item lists much the stored one never had", () => {
    const rows = history();
    const extra = ["06", "07", "08", "09", "11"].map((day) =>
      row(`2026-01-${day}`, Number(day), "UBER"),
    );

    expect(
      matchReconnectedItem(
        [stored("old", rows)],
        [account("new", [...renamed(rows), ...extra])],
        WINDOW_START,
      ),
    ).toEqual({ status: "different_accounts" });
  });
});
