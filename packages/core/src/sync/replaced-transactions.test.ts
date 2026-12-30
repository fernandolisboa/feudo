import { describe, expect, it } from "vitest";

import {
  findReplacedTransactions,
  findReplacementsToCarry,
  type ReplaceableTransaction,
} from "./replaced-transactions";

const EARLIER = new Date("2026-09-10T06:00:00.000Z");
const LATER = new Date("2026-09-11T06:00:00.000Z");

function row(overrides: Partial<ReplaceableTransaction> = {}): ReplaceableTransaction {
  return {
    id: "row",
    accountId: "account",
    type: "debit",
    amountCentavos: 4590,
    currency: "BRL",
    date: "2026-09-08",
    description: "PADARIA FIXTURE",
    counterpartDocumentHash: null,
    firstSeenAt: EARLIER,
    lastSeenAt: EARLIER,
    ...overrides,
  };
}

const gone = (overrides: Partial<ReplaceableTransaction> = {}) => row({ id: "gone", ...overrides });
const fresh = (overrides: Partial<ReplaceableTransaction> = {}) =>
  row({ id: "fresh", firstSeenAt: LATER, lastSeenAt: LATER, ...overrides });

const PAIR = [{ removedId: "gone", replacementId: "fresh" }];

describe("findReplacedTransactions", () => {
  it("pairs a removed row with the one that appeared after it", () => {
    expect(findReplacedTransactions([gone()], [fresh()])).toEqual(PAIR);
  });

  it.each<[string, Partial<ReplaceableTransaction>]>([
    ["another account", { accountId: "other" }],
    ["the other direction", { type: "credit" }],
    ["another amount", { amountCentavos: 4591 }],
    ["another currency", { currency: "USD" }],
    ["a date six days later", { date: "2026-09-14" }],
    ["a date six days earlier", { date: "2026-09-02" }],
    ["a row listed together with the removed one", { firstSeenAt: EARLIER }],
    ["another description", { description: "FARMACIA FIXTURE" }],
  ])("does not pair %s", (_, overrides) => {
    expect(findReplacedTransactions([gone()], [fresh(overrides)])).toEqual([]);
  });

  it.each(["2026-09-13", "2026-09-03"])("pairs dates five days apart (%s)", (date) => {
    expect(findReplacedTransactions([gone()], [fresh({ date })])).toEqual(PAIR);
  });

  it("does not pair two different counterparts, and ignores a missing one", () => {
    const from = gone({ counterpartDocumentHash: "a" });
    expect(findReplacedTransactions([from], [fresh({ counterpartDocumentHash: "b" })])).toEqual([]);
    expect(findReplacedTransactions([from], [fresh()])).toEqual(PAIR);
    expect(findReplacedTransactions([from], [fresh({ counterpartDocumentHash: "a" })])).toEqual(
      PAIR,
    );
  });

  it.each([
    ["Padaria Fixture", "COMPRA PADARIA FIXTURE 0012", true],
    ["COMPRA CARTAO PADARIA FIXTURE", "padaria fixtúre", true],
    ["PIX 123 MERCADO", "PIX 999 MERCADO", true],
    ["PADARIA FIXTURE", "PADARIA OUTRA", false],
    ["12345", "12345", true],
    ["12345", "99999", false],
    ["12345", "PADARIA 12345", false],
    ["***", "***", true],
  ])("compares %s with %s", (before, after, paired) => {
    expect(
      findReplacedTransactions([gone({ description: before })], [fresh({ description: after })]),
    ).toEqual(paired ? PAIR : []);
  });

  it("pairs nothing when the removed row has two candidates", () => {
    expect(findReplacedTransactions([gone()], [fresh(), fresh({ id: "twin" })])).toEqual([]);
  });

  it("pairs nothing when two removed rows claim the same one", () => {
    expect(findReplacedTransactions([gone(), gone({ id: "twin" })], [fresh()])).toEqual([]);
  });

  describe("identical purchases recreated together", () => {
    const olds = [gone({ id: "gone-b" }), gone({ id: "gone-a" })];
    const news = [fresh({ id: "fresh-b" }), fresh({ id: "fresh-a" })];

    it("pairs as many as there are in a stable order", () => {
      expect(findReplacedTransactions(olds, news)).toEqual([
        { removedId: "gone-a", replacementId: "fresh-a" },
        { removedId: "gone-b", replacementId: "fresh-b" },
      ]);
    });

    it("lets the two sides fall on different days", () => {
      const later = news.map((each) => ({ ...each, date: "2026-09-10" }));

      expect(findReplacedTransactions(olds, later)).toHaveLength(2);
    });

    it.each([
      ["one more live row", olds, [...news, fresh({ id: "fresh-c" })]],
      ["one more removed row", [...olds, gone({ id: "gone-c" })], news],
      ["live rows on two days", olds, [news[0], fresh({ id: "other", date: "2026-09-09" })]],
      ["removed rows on two days", [olds[0], gone({ id: "other", date: "2026-09-09" })], news],
      [
        "another removed row claiming one of them",
        [...olds, gone({ id: "wider", description: "PADARIA" })],
        news,
      ],
    ])("pairs nothing with %s", (_, removed, live) => {
      expect(
        findReplacedTransactions(
          removed.flatMap((each) => each ?? []),
          live.flatMap((each) => each ?? []),
        ),
      ).toEqual([]);
    });
  });

  it("counts a claim even from a removed row that has other candidates", () => {
    const narrow = gone({ id: "narrow", description: "PADARIA FIXTURE CENTRO" });
    const broad = gone({ id: "broad" });
    const centro = fresh({ id: "centro", description: "PADARIA FIXTURE CENTRO" });
    const norte = fresh({ id: "norte", description: "PADARIA FIXTURE NORTE" });

    expect(findReplacedTransactions([narrow, broad], [centro, norte])).toEqual([]);
  });

  it("follows a chain from the last removed link only", () => {
    const first = gone({ id: "a", firstSeenAt: EARLIER, lastSeenAt: EARLIER });
    const second = gone({ id: "b", firstSeenAt: LATER, lastSeenAt: LATER });
    const third = fresh({
      id: "c",
      firstSeenAt: new Date("2026-09-12T06:00:00.000Z"),
      lastSeenAt: new Date("2026-09-12T06:00:00.000Z"),
    });

    expect(findReplacedTransactions([first, second], [third])).toEqual([
      { removedId: "b", replacementId: "c" },
    ]);
  });

  it("never takes a removed row as its own successor", () => {
    const writtenLate = gone({ firstSeenAt: LATER });
    const later = new Date("2026-09-12T06:00:00.000Z");

    expect(
      findReplacedTransactions([writtenLate], [fresh({ firstSeenAt: later, lastSeenAt: later })]),
    ).toEqual(PAIR);
  });
});

describe("findReplacementsToCarry", () => {
  const NEXT = new Date("2026-09-12T06:00:00.000Z");
  const ids = (...list: string[]) => new Set(list);
  const none = ids();
  const next = (overrides: Partial<ReplaceableTransaction> = {}) =>
    fresh({ firstSeenAt: NEXT, lastSeenAt: NEXT, ...overrides });

  it("returns a pair only in the run that made it", () => {
    expect(
      findReplacementsToCarry([gone()], [fresh()], { removed: none, arrived: ids("fresh") }),
    ).toEqual(PAIR);
    expect(
      findReplacementsToCarry([gone()], [fresh()], { removed: ids("gone"), arrived: none }),
    ).toEqual(PAIR);
    expect(findReplacementsToCarry([gone()], [fresh()], { removed: none, arrived: none })).toEqual(
      [],
    );
  });

  it("returns every pair of identical rows once the last replacement arrives", () => {
    const olds = [gone({ id: "gone-a" }), gone({ id: "gone-b" })];
    const first = fresh({ id: "fresh-a" });
    const second = next({ id: "fresh-b" });

    expect(
      findReplacementsToCarry(olds, [first], {
        removed: ids("gone-a", "gone-b"),
        arrived: ids("fresh-a"),
      }),
    ).toEqual([]);
    expect(
      findReplacementsToCarry(olds, [first, second], { removed: none, arrived: ids("fresh-b") }),
    ).toEqual([
      { removedId: "gone-a", replacementId: "fresh-a" },
      { removedId: "gone-b", replacementId: "fresh-b" },
    ]);
  });

  it("leaves a pair an earlier run made out of the group that forms later", () => {
    const olds = [gone({ id: "gone-b" }), gone({ id: "gone-a" })];
    const settled = fresh({ id: "fresh-b" });

    expect(
      findReplacementsToCarry(olds, [settled, next({ id: "fresh-a" })], {
        removed: ids("gone-a"),
        arrived: ids("fresh-a"),
      }),
    ).toEqual([{ removedId: "gone-a", replacementId: "fresh-a" }]);
  });

  it("carries on from a replacement that is itself removed in this run", () => {
    const second = gone({ id: "b", firstSeenAt: LATER, lastSeenAt: LATER });

    expect(
      findReplacementsToCarry([gone({ id: "a" }), second], [next({ id: "c" })], {
        removed: ids("b"),
        arrived: ids("c"),
      }),
    ).toEqual([{ removedId: "b", replacementId: "c" }]);
  });

  it("does not hand an older link of a chain to a later row", () => {
    const first = gone({ id: "a" });
    const second = gone({ id: "b", firstSeenAt: LATER, lastSeenAt: LATER });

    expect(
      findReplacementsToCarry(
        [first, second],
        [
          fresh({ id: "c", firstSeenAt: NEXT, lastSeenAt: NEXT }),
          fresh({
            id: "d",
            firstSeenAt: new Date("2026-09-13T06:00:00.000Z"),
            lastSeenAt: new Date("2026-09-13T06:00:00.000Z"),
          }),
        ],
        { removed: none, arrived: ids("d") },
      ),
    ).toEqual([]);
  });
});
