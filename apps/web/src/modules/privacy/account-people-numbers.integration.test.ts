import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";

import { member } from "@/modules/auth/schema";
import { getBanksPageProps } from "@/modules/banking-intel";
import { householdScope } from "@/modules/households";
import { getOverviewPageProps } from "@/modules/ledger";
import { getReservePageProps } from "@/modules/reserve";
import { bankAccount, bankAccountPerson } from "@/modules/sync/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { joinHousehold, withTwoUsers } from "@/modules/sync/test/with-two-users";

import { buildArcaSummaryDocument } from "./arca-summary";

const NOW = new Date("2026-10-01T15:00:00.000Z");
const MONTHS = ["06", "07", "08", "09"];

describe("a shared account's kind and people", () => {
  it("change nothing in the overview, averages, reserve, bank comparison or Arca summary", async () => {
    await withTwoUsers(async ({ db, userA, userB, householdA }) => {
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        accounts: [seedAccount({ balanceCentavos: 2_000_00 })],
        transactions: MONTHS.flatMap((month) => [
          seedTransaction({
            providerTransactionId: `salary-${month}`,
            date: `2026-${month}-05`,
            description: "SALARIO",
            providerCategory: "Salary",
            type: "credit",
            amountCentavos: 5_000_00,
          }),
          seedTransaction({
            providerTransactionId: `rent-${month}`,
            date: `2026-${month}-06`,
            description: "PIX ENVIADO CONDOMINIO",
            type: "debit",
            amountCentavos: -800_00,
          }),
        ]),
      });
      const numbers = async () => ({
        overview: await getOverviewPageProps(userA.session, { mes: "2026-09" }, NOW),
        reserve: await getReservePageProps(userA.session, NOW),
        banks: await getBanksPageProps(userA.session, NOW),
        arca: await buildArcaSummaryDocument(userA.session, NOW),
      });
      await joinHousehold(db, userB.id, householdA);
      const [other] = await db
        .select({ id: member.id })
        .from(member)
        .where(and(eq(member.userId, userB.id), eq(member.organizationId, householdA)));
      const [account] = await db.select({ id: bankAccount.id }).from(bankAccount);
      // As an account marked before this change: the label alone.
      await db.update(bankAccount).set({ label: "shared", sharedSince: "2026-06-01" });
      const before = await numbers();

      await db.update(bankAccount).set({ sharedKind: "shared" });
      await db.insert(bankAccountPerson).values({
        accountId: account?.id ?? "",
        householdId: householdA,
        memberId: other?.id ?? "",
      });

      expect(before.overview.incomeCentavos).toBe(5_000_00);
      expect(await numbers()).toEqual(before);
    });
  });
});
