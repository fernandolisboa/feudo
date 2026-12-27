import { describe, expect, it } from "vitest";
import { parseYearMonth } from "@feudo/core";

import { householdScope } from "@/modules/households";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers } from "@/modules/sync/test/with-two-users";

import { getHouseholdCardSpend } from "./card-spend";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const CLOCK = { now: NOW, timeZone: "America/Sao_Paulo", analysisStart: null };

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

describe("getHouseholdCardSpend (integration)", () => {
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

      expect(await getHouseholdCardSpend(db, householdScope(userA.session), CLOCK)).toEqual({
        averageCentavos: 200_00,
        monthsUsed: [parseYearMonth("2026-10"), parseYearMonth("2026-11")],
      });
      expect(
        await getHouseholdCardSpend(db, householdScope(userA.session), {
          ...CLOCK,
          analysisStart: "2026-10-04",
        }),
      ).toEqual({ averageCentavos: 100_00, monthsUsed: [parseYearMonth("2026-11")] });
      expect(await getHouseholdCardSpend(db, householdScope(userB.session), CLOCK)).toBeNull();
    });
  });
});
