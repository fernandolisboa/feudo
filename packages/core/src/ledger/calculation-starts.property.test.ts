import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { roundHalfAwayFromZero } from "../money/money";
import { firstCompleteMonth, isCounted } from "./analysis-start";
import {
  accountStart,
  averagesBasis,
  calculationStarts,
  earliestStart,
  reportedStart,
  sharedStart,
} from "./calculation-starts";
import { averageCardSpend } from "./card-spend";
import { averageFixedCost, averageIncome, type DashboardLine } from "./dashboard";
import { resolveLedger, type LedgerTransaction } from "./transfers/resolve-ledger";
import { shiftIsoDate, shiftYearMonth, parseYearMonth, type YearMonth } from "./year-month";

const REFERENCE = parseYearMonth("2027-01");

const dateArb = fc
  .integer({ min: 0, max: 240 })
  .map((offset) => shiftIsoDate("2026-05-15", offset));
const startArb = fc.option(dateArb, { nil: null });

const userArb = fc.constantFrom("ana", "bia", "caio");
const accountIdArb = fc.constantFrom("a1", "a2", "a3");
const peopleArb = fc.uniqueArray(userArb, { minLength: 1, maxLength: 3 });
const accountsArb = fc
  .tuple(peopleArb, peopleArb, peopleArb)
  .map((people) => people.map((peopleIds, index) => ({ id: `a${String(index + 1)}`, peopleIds })));

const lineArb = fc.record({
  accountId: accountIdArb,
  month: fc.integer({ min: -8, max: 0 }).map((offset) => shiftYearMonth(REFERENCE, offset)),
  kind: fc.constantFrom("income" as const, "fixed" as const, "variable" as const, null),
  type: fc.constantFrom("credit" as const, "debit" as const),
  amountCentavos: fc.integer({ min: 1, max: 1_000_000_00 }),
  categoryId: fc.constant(null),
  currency: fc.constant("BRL"),
});

const transactionArb = fc.record({
  accountId: accountIdArb,
  offset: fc.integer({ min: 0, max: 12 }),
  magnitude: fc.constantFrom(100, 200),
  type: fc.constantFrom("credit" as const, "debit" as const),
});

// The rules as they were with one household date, kept here as the oracle.
function fixedCostBefore(
  lines: readonly DashboardLine[],
  month: YearMonth,
  analysisStart: string | null,
) {
  const first = analysisStart === null ? null : firstCompleteMonth(analysisStart);
  const used = Array.from({ length: 6 }, (_, index) => shiftYearMonth(month, index - 6))
    .filter((each) => first === null || each >= first)
    .flatMap((each) => {
      const inMonth = lines.filter((line) => line.month === each);
      if (!inMonth.some((line) => line.kind !== null)) return [];
      const total = inMonth
        .filter((line) => line.kind === "fixed")
        .reduce(
          (sum, line) => sum + (line.type === "debit" ? line.amountCentavos : -line.amountCentavos),
          0,
        );
      return [{ month: each, total }];
    });
  if (used.length === 0) return null;
  return {
    averageCentavos: roundHalfAwayFromZero(
      used.reduce((sum, entry) => sum + entry.total, 0) / used.length,
    ),
    monthsUsed: used.map((entry) => entry.month),
    isEstimate: used.length < 3,
  };
}

describe("when nobody has a date of their own", () => {
  it("averages exactly what one household date averaged", () => {
    fc.assert(
      fc.property(
        startArb,
        accountsArb,
        fc.array(lineArb, { maxLength: 30 }),
        (householdStart, accounts, lines) => {
          const starts = calculationStarts({ householdStart, ownStarts: new Map(), accounts });
          const noPeople = calculationStarts({
            householdStart,
            ownStarts: new Map(),
            accounts: [],
          });
          const month = shiftYearMonth(REFERENCE, -1);

          expect(averageFixedCost({ month: REFERENCE, lines, starts }).average).toEqual(
            fixedCostBefore(lines, REFERENCE, householdStart),
          );
          expect(averageIncome({ month, lines, starts })).toEqual(
            averageIncome({ month, lines, starts: noPeople }),
          );
          expect(averageCardSpend({ month, lines, starts })).toEqual(
            averageCardSpend({ month, lines, starts: noPeople }),
          );
          expect(averageIncome({ month, lines, starts })?.previousGroup ?? false).toBe(false);
          expect(sharedStart(starts)).toEqual({ differ: false, start: householdStart });
          expect(earliestStart(starts)).toBe(householdStart);
          expect(reportedStart(starts, REFERENCE).start).toBe(householdStart);
          for (const account of accounts) {
            expect(accountStart(starts, account.id)).toBe(householdStart);
          }
        },
      ),
    );
  });

  it("pairs exactly the transfers it paired before", () => {
    fc.assert(
      fc.property(
        startArb,
        accountsArb,
        fc.array(transactionArb, { maxLength: 12 }),
        (householdStart, accounts, entries) => {
          const rows: LedgerTransaction[] = entries.map((entry, index) => ({
            id: `t${String(index)}`,
            accountId: entry.accountId,
            accountType: "checking",
            date: shiftIsoDate(householdStart ?? "2026-09-01", entry.offset - 6),
            amountCentavos: entry.magnitude,
            currency: "BRL",
            type: entry.type,
            counterpartDocumentHash: null,
            counterpartType: null,
            accountHolderDocumentHash: null,
            description: "PIX",
            providerCategory: null,
            manual: null,
            transferMark: null,
          }));
          const context = {
            rules: [],
            kinds: { overrides: new Map(), householdSubcategories: new Map() },
            holderDocumentHashes: new Set<string>(),
            links: [],
          };
          const withStarts = calculationStarts({
            householdStart,
            ownStarts: new Map(),
            accounts,
          });

          expect(resolveLedger(rows, { ...context, starts: withStarts })).toEqual(
            resolveLedger(rows, {
              ...context,
              starts: calculationStarts({
                householdStart: null,
                ownStarts: new Map(),
                accounts: [],
              }),
            }),
          );
        },
      ),
    );
  });
});

describe("an account with several people", () => {
  it("never starts later when a person is added", () => {
    fc.assert(
      fc.property(
        startArb,
        fc.dictionary(userArb, dateArb),
        peopleArb,
        userArb,
        (householdStart, own, peopleIds, added) => {
          const ownStarts = new Map(Object.entries(own));
          const startWith = (people: string[]) =>
            accountStart(
              calculationStarts({
                householdStart,
                ownStarts,
                accounts: [{ id: "a1", peopleIds: people }],
              }),
              "a1",
            );
          const before = startWith(peopleIds);
          const after = startWith([...peopleIds, added]);

          expect(after === null || (before !== null && after <= before)).toBe(true);
        },
      ),
    );
  });

  it("counts each of its rows once", () => {
    fc.assert(
      fc.property(
        startArb,
        fc.dictionary(userArb, dateArb),
        peopleArb,
        fc.array(lineArb, { maxLength: 30 }),
        (householdStart, own, peopleIds, generated) => {
          const lines = generated.map((line) => ({ ...line, accountId: "a1" }));
          const ownStarts = new Map(Object.entries(own));
          const starts = calculationStarts({
            householdStart,
            ownStarts,
            accounts: [{ id: "a1", peopleIds }],
          });
          const basis = averagesBasis(starts, REFERENCE);
          const expected = basis === null ? null : fixedCostBefore(lines, REFERENCE, basis.start);
          const counted = lines.filter((line) =>
            isCounted(`${line.month}-28`, accountStart(starts, "a1")),
          );

          expect(averageFixedCost({ month: REFERENCE, lines: counted, starts }).average).toEqual(
            expected,
          );
        },
      ),
    );
  });
});
