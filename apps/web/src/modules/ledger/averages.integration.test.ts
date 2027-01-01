import { describe, expect, it } from "vitest";
import { parseYearMonth } from "@feudo/core";

import { householdScope } from "@/modules/households";
import { householdSettings } from "@/modules/households/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers } from "@/modules/sync/test/with-two-users";

import { getHouseholdAverages } from "./averages";
import { transactionIdFor } from "./test/transaction-id-for";
import { createTransactionLinkRepository } from "./transaction-link-repository";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const CLOCK = { now: NOW, timeZone: "America/Sao_Paulo" };

const ACCOUNTS = [
  seedAccount({ providerAccountId: "card", type: "credit_card", name: "Cartão" }),
  seedAccount({ providerAccountId: "checking" }),
];

function spend(id: string, account: string, date: string, amountCentavos: number) {
  return seedTransaction({
    providerTransactionId: id,
    providerAccountId: account,
    date,
    amountCentavos: -amountCentavos,
  });
}

describe("getHouseholdAverages (integration)", () => {
  it("averages only the household's credit card debits over its complete months", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        accounts: ACCOUNTS,
        transactions: [
          spend("a1", "card", "2026-10-05", 300_00),
          spend("a2", "card", "2026-11-05", 100_00),
          spend("a3", "card", "2026-12-05", 999_00),
          spend("a4", "checking", "2026-11-05", 500_00),
        ],
      });

      expect(
        (await getHouseholdAverages(db, householdScope(userA.session), CLOCK)).cardSpend,
      ).toEqual({
        averageCentavos: 200_00,
        monthsUsed: [parseYearMonth("2026-10"), parseYearMonth("2026-11")],
        previousGroup: false,
      });
      expect(await getHouseholdAverages(db, householdScope(userB.session), CLOCK)).toEqual({
        income: null,
        cardSpend: null,
        hasCompleteMonth: true,
      });
      await db.insert(householdSettings).values({
        householdId: userA.session.householdId,
        timeZone: "America/Sao_Paulo",
        reserveMultiple: 6,
        analysisStart: "2026-10-04",
      });
      expect(
        (await getHouseholdAverages(db, householdScope(userA.session), CLOCK)).cardSpend,
      ).toEqual({
        averageCentavos: 100_00,
        monthsUsed: [parseYearMonth("2026-11")],
        previousGroup: false,
      });
    });
  });

  it("nets a purchase and its linked refund on the card to zero", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      const household = householdScope(userA.session);
      const refund = (id: string, date: string, amountCentavos: number) =>
        seedTransaction({
          providerTransactionId: id,
          providerAccountId: "card",
          date,
          amountCentavos,
          type: "credit",
        });
      await seedSyncedConnection(db, userA, {
        household,
        accounts: ACCOUNTS,
        transactions: [
          spend("kept", "card", "2026-10-05", 300_00),
          spend("pass-through", "card", "2026-11-05", 100_00),
          spend("bought", "card", "2026-11-06", 700_00),
          refund("refunded", "2026-11-07", 700_00),
          spend("bought-before", "card", "2026-09-28", 50_00),
          refund("refunded-after", "2026-10-08", 50_00),
          refund("bill-payment", "2026-11-10", 400_00),
        ],
      });
      const links = createTransactionLinkRepository(household);
      for (const [debit, credit] of [
        ["bought", "refunded"],
        ["bought-before", "refunded-after"],
      ] as const) {
        expect(
          await links.confirm(
            db,
            {
              debitTransactionId: await transactionIdFor(db, debit),
              creditTransactionId: await transactionIdFor(db, credit),
              kind: "offset",
            },
            userA.id,
          ),
        ).toBe("ok");
      }

      expect((await getHouseholdAverages(db, household, CLOCK)).cardSpend).toEqual({
        averageCentavos: 200_00,
        monthsUsed: [parseYearMonth("2026-10"), parseYearMonth("2026-11")],
        previousGroup: false,
      });
    });
  });

  it("averages only the household's own income over its complete months", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      const salary = (id: string, date: string, amountCentavos: number) =>
        seedTransaction({
          providerTransactionId: id,
          providerAccountId: "checking",
          date,
          amountCentavos,
          type: "credit",
          providerCategory: "Salary",
        });
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        accounts: ACCOUNTS,
        transactions: [
          salary("s1", "2026-10-05", 500_00),
          salary("s2", "2026-11-05", 300_00),
          salary("s3", "2026-12-05", 999_00),
        ],
      });

      expect((await getHouseholdAverages(db, householdScope(userA.session), CLOCK)).income).toEqual(
        {
          averageCentavos: 400_00,
          monthsUsed: [parseYearMonth("2026-10"), parseYearMonth("2026-11")],
          previousGroup: false,
        },
      );
      expect(
        (await getHouseholdAverages(db, householdScope(userB.session), CLOCK)).income,
      ).toBeNull();
    });
  });
});
