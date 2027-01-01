import { parseYearMonth } from "@feudo/core";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member } from "@/modules/auth/schema";
import { householdScope } from "@/modules/households";
import { householdSettings, memberAnalysisStart } from "@/modules/households/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { seedUser, withTwoUsers, type SeededUser } from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";

import { getLedgerAnalysisFacts, overviewAnalysisFacts } from "./analysis-facts";
import { getOverviewPageProps } from "./overview-page-props";
import { getTransactionsPageProps } from "./page-props";

const NOW = new Date("2026-11-20T12:00:00.000Z");
const CAIO_ITEM = "33333333-3333-4333-8333-333333333333";

// Ana counts from the household's 14 July, Caio from 10 October.
async function withAnaAndCaio(
  run: (home: { db: Database; ana: SeededUser }) => Promise<void>,
): Promise<void> {
  await withTwoUsers(async ({ db, userA: ana, householdA }) => {
    await db.insert(householdSettings).values({
      householdId: householdA,
      timeZone: "America/Sao_Paulo",
      reserveMultiple: 6,
      analysisStart: "2026-07-14",
    });
    const caio = await seedUser(db, "Caio", householdA, "member");
    const [row] = await db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, caio.id), eq(member.organizationId, householdA)));
    await db
      .insert(memberAnalysisStart)
      .values({ householdId: householdA, memberId: row?.id ?? "", analysisStart: "2026-10-10" });

    const household = householdScope(ana.session);
    const rent = (id: string, providerAccountId: string, date: string) =>
      seedTransaction({
        providerTransactionId: id,
        providerAccountId,
        date,
        description: "PIX ENVIADO CONDOMINIO",
        type: "debit",
        amountCentavos: -100_000,
      });
    await seedSyncedConnection(db, ana, {
      household,
      transactions: ["07", "08", "09", "10", "11"].map((month) =>
        rent(`ana-${month}`, "acc-1", `2026-${month}-08`),
      ),
    });
    await seedSyncedConnection(db, caio, {
      household,
      itemId: CAIO_ITEM,
      institutionName: "Banco Caio",
      accounts: [
        seedAccount({
          providerAccountId: "acc-caio",
          providerItemId: CAIO_ITEM,
          name: "Conta do Caio",
          balanceCentavos: 7,
        }),
      ],
      transactions: [
        rent("caio-09", "acc-caio", "2026-09-05"),
        rent("caio-10", "acc-caio", "2026-10-15"),
      ],
    });

    await run({ db, ana });
  });
}

describe("screens with a calculation start per person (integration)", () => {
  it("names who starts in the month, from which the average is the previous group's", async () => {
    await withAnaAndCaio(async ({ ana }) => {
      const october = await getOverviewPageProps(ana.session, { mes: "2026-10" }, NOW);

      expect(october.startNotice).toBe("Caio conta a partir de 10/10/2026.");
      expect(october.spendingCentavos).toBe(200_000);
      expect(october.tiles.averageFixedCost.meta).toContain("ainda do grupo anterior");

      const september = await getOverviewPageProps(ana.session, { mes: "2026-09" }, NOW);

      expect(september.startNotice).toBeNull();
      expect(september.spendingCentavos).toBe(100_000);
      expect(september.tiles.averageFixedCost.meta).not.toContain("grupo anterior");
    });
  });

  it("keeps the previous group's average while the newcomer has no complete month", async () => {
    await withAnaAndCaio(async ({ ana }) => {
      const props = await getOverviewPageProps(
        ana.session,
        {},
        new Date("2026-10-20T12:00:00.000Z"),
      );

      expect(props.tiles.averageFixedCost.meta).toContain("ainda do grupo anterior");
      expect(props.analysisStartScope).toBe("averages");
      expect(overviewAnalysisFacts(props)).toContainEqual(
        expect.objectContaining({
          key: "ledger.analysis_start",
          value: "as médias contam a partir de 14/07/2026",
        }),
      );
    });
  });

  it("does not put one date on record-only rows that predate different accounts' starts", async () => {
    await withAnaAndCaio(async ({ ana }) => {
      const props = await getTransactionsPageProps(ana.session, { mes: "2026-09" }, NOW);

      expect(props.recordOnly).toEqual({ count: 1, startLabel: null, all: false });
    });
  });

  it("does not give the analyst an average counted from another date than the one it states", async () => {
    await withAnaAndCaio(async ({ ana }) => {
      const december = new Date("2026-12-05T12:00:00.000Z");

      const facts = await getLedgerAnalysisFacts(
        householdScope(ana.session),
        parseYearMonth("2026-11"),
        december,
      );

      expect(facts).toContainEqual(
        expect.objectContaining({
          key: "ledger.analysis_start",
          value: "as médias contam a partir de 10/10/2026",
        }),
      );
      expect(facts.map((fact) => fact.key)).not.toContain("ledger.average_fixed_cost");

      const current = await getLedgerAnalysisFacts(
        householdScope(ana.session),
        parseYearMonth("2026-12"),
        december,
      );

      expect(current.map((fact) => fact.key)).toContain("ledger.average_fixed_cost");
    });
  });
});
