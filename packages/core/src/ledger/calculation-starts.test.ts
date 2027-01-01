import { describe, expect, it } from "vitest";

import { computeReserveTarget } from "../reserve/target";
import { isCounted } from "./analysis-start";
import type { CategorizationRule } from "./categories/categorize";
import {
  accountStart,
  averagesBasis,
  calculationStarts,
  earliestStart,
  peopleFingerprint,
  reportedStart,
  sharedStart,
  startsInMonth,
} from "./calculation-starts";
import { averageFixedCost, type DashboardLine } from "./dashboard";
import { resolveLedger, type LedgerTransaction } from "./transfers/resolve-ledger";
import { parseYearMonth } from "./year-month";

const HOUSEHOLD_START = "2026-07-14";
const CAIO_START = "2026-10-10";

const month = parseYearMonth;

function starts(ownStarts: Record<string, string> = { caio: CAIO_START }) {
  return calculationStarts({
    householdStart: HOUSEHOLD_START,
    ownStarts: new Map(Object.entries(ownStarts)),
    accounts: [
      { id: "ana-checking", peopleIds: ["ana"] },
      { id: "bia-checking", peopleIds: ["bia"] },
      { id: "caio-checking", peopleIds: ["caio"] },
    ],
  });
}

function transaction(
  id: string,
  accountId: string,
  date: string,
  amountCentavos: number,
  overrides: Partial<LedgerTransaction> = {},
): LedgerTransaction {
  return {
    id,
    accountId,
    accountType: "checking",
    date,
    amountCentavos,
    currency: "BRL",
    type: amountCentavos < 0 ? "debit" : "credit",
    counterpartDocumentHash: null,
    counterpartType: null,
    accountHolderDocumentHash: null,
    description: "PIX",
    providerCategory: null,
    manual: null,
    transferMark: null,
    ...overrides,
  };
}

const MONTHS = ["07", "08", "09", "10", "11", "12"].map((value) => `2026-${value}`);

function rent(id: string, accountId: string, date: string, amountCentavos: number) {
  return transaction(id, accountId, date, -amountCentavos, {
    manual: { type: "product", id: "housing.rent" },
  });
}

// Ana and Bia pay R$ 6.000 of fixed costs a month between them; Caio pays
// R$ 3.000 up to October and R$ 2.000 after, always before the 10th.
const FIXED_COSTS = MONTHS.flatMap((value) => [
  rent(`ana-${value}`, "ana-checking", `${value}-08`, 400_000),
  rent(`bia-${value}`, "bia-checking", `${value}-08`, 200_000),
  rent(`caio-${value}`, "caio-checking", `${value}-05`, value <= "2026-10" ? 300_000 : 200_000),
]);

function fixedCostLines(
  rows: readonly LedgerTransaction[],
  calculation: ReturnType<typeof starts>,
): (DashboardLine & { accountId: string })[] {
  const resolved = resolveLedger(rows, {
    rules: [],
    kinds: { overrides: new Map(), householdSubcategories: new Map() },
    holderDocumentHashes: new Set(["ana-doc", "caio-doc"]),
    links: [],
    starts: calculation,
  });
  return rows.flatMap((row, index) => {
    if (!isCounted(row.date, accountStart(calculation, row.accountId))) return [];
    return [
      {
        accountId: row.accountId,
        month: month(row.date.slice(0, 7)),
        kind: resolved[index]?.kind ?? null,
        type: row.type,
        amountCentavos: row.amountCentavos,
        categoryId: null,
        currency: row.currency,
      },
    ];
  });
}

function targetAt(reference: string, calculation: ReturnType<typeof starts>) {
  const detail = averageFixedCost({
    month: month(reference),
    lines: fixedCostLines(FIXED_COSTS, calculation),
    starts: calculation,
  });
  return {
    ...detail,
    target: detail.average ? computeReserveTarget(detail.average, 6).targetCentavos : null,
  };
}

describe("the worked example: Ana and Bia from 14/07, Caio from 10/10", () => {
  it("averages November and December with everyone for January 2027", () => {
    const { average, basis, target } = targetAt("2027-01", starts());

    expect(average).toEqual({
      averageCentavos: 800_000,
      monthsUsed: ["2026-11", "2026-12"],
      isEstimate: true,
    });
    expect(target).toBe(4_800_000);
    expect(basis).toEqual({ start: CAIO_START, firstMonth: "2026-11", previousGroup: false });
  });

  it("keeps Ana and Bia's average for November 2026, marked as the previous group's", () => {
    const { average, basis } = targetAt("2026-11", starts());

    expect(average).toEqual({
      averageCentavos: 600_000,
      monthsUsed: ["2026-08", "2026-09", "2026-10"],
      isEstimate: false,
    });
    expect(basis).toEqual({ start: HOUSEHOLD_START, firstMonth: "2026-08", previousGroup: true });
  });

  it("calls no average the previous group's in a month before the newcomer started", () => {
    expect(targetAt("2026-09", starts()).basis?.previousGroup).toBe(false);
    expect(targetAt("2026-10", starts()).basis?.previousGroup).toBe(true);
  });

  it("reads one household date as before", () => {
    const { average, target } = targetAt("2027-01", starts({}));

    expect(average?.averageCentavos).toBe(860_000);
    expect(target).toBe(5_160_000);
  });

  it("treats a transfer from Ana to Caio as internal only once both count", () => {
    const calculation = starts();
    const transfer = (id: string, date: string) => [
      transaction(`${id}-out`, "ana-checking", date, -50_000, {
        counterpartDocumentHash: "caio-doc",
        counterpartType: "cpf",
        accountHolderDocumentHash: "ana-doc",
      }),
      transaction(`${id}-in`, "caio-checking", date, 50_000, {
        counterpartDocumentHash: "ana-doc",
        counterpartType: "cpf",
        accountHolderDocumentHash: "caio-doc",
      }),
    ];

    const resolved = resolveLedger(
      [...transfer("sep", "2026-09-10"), ...transfer("nov", "2026-11-10")],
      {
        rules: [],
        kinds: { overrides: new Map(), householdSubcategories: new Map() },
        holderDocumentHashes: new Set(["ana-doc", "caio-doc"]),
        links: [],
        starts: calculation,
      },
    );

    expect(resolved.map((row) => [row.id, row.internalTransfer !== null])).toEqual([
      ["sep-out", false],
      ["sep-in", false],
      ["nov-out", true],
      ["nov-in", true],
    ]);
  });
});

describe("calculationStarts", () => {
  it("starts an account at the earliest start among its people, none being earliest", () => {
    const withShared = calculationStarts({
      householdStart: HOUSEHOLD_START,
      ownStarts: new Map([
        ["bia", "2026-09-01"],
        ["caio", CAIO_START],
      ]),
      accounts: [
        { id: "bia-caio", peopleIds: ["caio", "bia"] },
        { id: "caio", peopleIds: ["caio"] },
      ],
    });
    const everything = calculationStarts({
      householdStart: null,
      ownStarts: new Map([["caio", CAIO_START]]),
      accounts: [{ id: "caio-ana", peopleIds: ["caio", "ana"] }],
    });

    expect(accountStart(withShared, "bia-caio")).toBe("2026-09-01");
    expect(accountStart(withShared, "caio")).toBe(CAIO_START);
    expect(earliestStart(withShared)).toBe("2026-09-01");
    expect(accountStart(everything, "caio-ana")).toBeNull();
    expect(accountStart(everything, "unknown")).toBeNull();
  });

  it("falls back to the household's date for a person without one of their own", () => {
    expect(accountStart(starts(), "ana-checking")).toBe(HOUSEHOLD_START);
  });

  it("knows whether everyone starts on the same day", () => {
    expect(sharedStart(starts({}))).toEqual({ differ: false, start: HOUSEHOLD_START });
    expect(sharedStart(starts())).toEqual({ differ: true });
    expect(sharedStart(starts({ ana: CAIO_START, bia: CAIO_START, caio: CAIO_START }))).toEqual({
      differ: false,
      start: CAIO_START,
    });
  });

  it("names who starts in a month", () => {
    expect(startsInMonth(starts(), month("2026-07"))).toEqual([
      { start: HOUSEHOLD_START, userIds: ["ana", "bia"] },
    ]);
    expect(startsInMonth(starts(), month("2026-10"))).toEqual([
      { start: CAIO_START, userIds: ["caio"] },
    ]);
    expect(startsInMonth(starts(), month("2026-09"))).toEqual([]);
  });
});

describe("averagesBasis", () => {
  it("never takes the month in progress as complete", () => {
    expect(averagesBasis(starts(), month("2026-11"))?.start).toBe(HOUSEHOLD_START);
    expect(averagesBasis(starts(), month("2026-12"))?.start).toBe(CAIO_START);
    expect(averagesBasis(starts(), month("2026-07"))).toBeNull();
    expect(averagesBasis(starts(), month("2026-08"))).toBeNull();
    expect(averagesBasis(starts(), month("2026-09"))?.firstMonth).toBe("2026-08");
  });

  it("counts the start month when the start is its first day", () => {
    const onTheFirst = starts({ caio: "2026-10-01" });

    expect(averagesBasis(onTheFirst, month("2026-11"))).toEqual({
      start: "2026-10-01",
      firstMonth: "2026-10",
      previousGroup: false,
    });
  });

  it("uses everything while the only complete group has no start", () => {
    const calculation = calculationStarts({
      householdStart: null,
      ownStarts: new Map([["caio", CAIO_START]]),
      accounts: [
        { id: "ana", peopleIds: ["ana"] },
        { id: "caio", peopleIds: ["caio"] },
      ],
    });

    expect(averagesBasis(calculation, month("2026-11"))).toEqual({
      start: null,
      firstMonth: null,
      previousGroup: true,
    });
  });

  it("falls back to the household's date while nobody has an account", () => {
    const empty = calculationStarts({
      householdStart: HOUSEHOLD_START,
      ownStarts: new Map([["caio", CAIO_START]]),
      accounts: [],
    });

    expect(averagesBasis(empty, month("2027-01"))?.start).toBe(HOUSEHOLD_START);
    expect(earliestStart(empty)).toBe(HOUSEHOLD_START);
  });
});

describe("reportedStart", () => {
  it("is everyone's date while starts are equal, complete month or not", () => {
    expect(reportedStart(starts({}), month("2026-07"))).toEqual({
      start: HOUSEHOLD_START,
      scope: "everyone",
    });
  });

  it("is the date the averages are based on while starts differ", () => {
    expect(reportedStart(starts(), month("2026-11"))).toEqual({
      start: HOUSEHOLD_START,
      scope: "averages",
    });
    expect(reportedStart(starts(), month("2027-01"))).toEqual({
      start: CAIO_START,
      scope: "averages",
    });
  });

  it("is the earliest date while starts differ and no month is complete", () => {
    expect(reportedStart(starts(), month("2026-07"))).toEqual({
      start: HOUSEHOLD_START,
      scope: "earliest",
    });
  });
});

const NO_RULES = {
  rules: [],
  kinds: { overrides: new Map(), householdSubcategories: new Map() },
  holderDocumentHashes: new Set<string>(),
  links: [],
};

describe("a transfer held back by the starts", () => {
  const cardBill = (date: string, overrides: Partial<LedgerTransaction> = {}) => [
    transaction("bill-out", "ana-checking", date, -90_000, {
      description: "PAGAMENTO DE FATURA",
      ...overrides,
    }),
    transaction("bill-in", "caio-checking", date, 90_000, {
      accountType: "credit_card",
      description: "PAGAMENTO RECEBIDO",
    }),
  ];
  const sameOwner = (date: string) => [
    transaction("pix-out", "caio-checking", date, -40_000),
    transaction("pix-in", "ana-checking", date, 40_000, {
      providerCategory: "Same person transfer",
    }),
  ];

  function resolve(
    rows: LedgerTransaction[],
    calculation = starts(),
    rules: CategorizationRule[] = [],
  ) {
    return new Map(
      resolveLedger(rows, { ...NO_RULES, rules, starts: calculation }).map((row) => [row.id, row]),
    );
  }

  it("leaves the counting side's default or provider transfer uncategorized", () => {
    const resolved = resolve([...cardBill("2026-09-10"), ...sameOwner("2026-09-21")]);

    for (const id of ["bill-out", "pix-in"]) {
      expect(resolved.get(id)).toMatchObject({
        categorization: null,
        kind: null,
        internalTransfer: null,
      });
    }
  });

  it("is a transfer again once both sides count, or when starts are equal", () => {
    for (const resolved of [
      resolve([...cardBill("2026-11-10"), ...sameOwner("2026-11-20")]),
      resolve([...cardBill("2026-09-10"), ...sameOwner("2026-09-21")], starts({})),
    ]) {
      expect([...resolved.values()].map((row) => row.kind)).toEqual(
        Array.from({ length: 4 }, () => "transfer"),
      );
    }
  });

  it("keeps a transfer with no other side to hold it back", () => {
    const resolved = resolve(cardBill("2026-09-10").slice(0, 1));

    expect(resolved.get("bill-out")?.kind).toBe("transfer");
  });

  it("keeps what a member or a household rule filed as a transfer", () => {
    const manual = resolve(
      cardBill("2026-09-10", { manual: { type: "product", id: "transfers.card-bill" } }),
    );
    const ruled = resolve(cardBill("2026-09-10"), starts(), [
      {
        id: "rule",
        pattern: "PAGAMENTO DE FATURA",
        subcategory: { type: "product", id: "transfers.card-bill" },
        direction: null,
        amount: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    expect(manual.get("bill-out")?.kind).toBe("transfer");
    expect(ruled.get("bill-out")?.categorization?.source).toBe("rule");
    expect(ruled.get("bill-out")?.kind).toBe("transfer");
  });

  it.each(["pix-out", "pix-in"])(
    "carries a mark on %s to the other leg across different starts",
    (marked) => {
      const resolved = resolve(
        sameOwner("2026-09-21").map((row) =>
          row.id === marked ? { ...row, transferMark: true } : row,
        ),
      );

      expect([...resolved.values()].map((row) => [row.id, row.kind])).toEqual([
        ["pix-out", "transfer"],
        ["pix-in", "transfer"],
      ]);
      expect(resolved.get(marked)?.internalTransfer).toEqual({ source: "mark" });
      expect(
        resolved.get(marked === "pix-out" ? "pix-in" : "pix-out")?.internalTransfer,
      ).toMatchObject({ source: "pair" });
    },
  );
});

describe("peopleFingerprint", () => {
  it("changes when a person enters, leaves or changes date, and with nothing else", () => {
    const base = peopleFingerprint(starts());
    const reordered = calculationStarts({
      householdStart: HOUSEHOLD_START,
      ownStarts: new Map([["caio", CAIO_START]]),
      accounts: [
        { id: "x", peopleIds: ["caio", "bia", "ana"] },
        { id: "y", peopleIds: ["ana"] },
      ],
    });
    const withoutCaio = calculationStarts({
      householdStart: HOUSEHOLD_START,
      ownStarts: new Map(),
      accounts: [
        { id: "x", peopleIds: ["ana"] },
        { id: "y", peopleIds: ["bia"] },
      ],
    });

    expect(peopleFingerprint(reordered)).toBe(base);
    expect(peopleFingerprint(withoutCaio)).not.toBe(base);
    expect(peopleFingerprint(starts({ caio: "2026-11-01" }))).not.toBe(base);
  });
});
