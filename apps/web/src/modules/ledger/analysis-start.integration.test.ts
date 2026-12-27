import { describe, expect, it } from "vitest";
import { formatMoney } from "@feudo/core";

import { householdScope } from "@/modules/households";
import { householdSettings } from "@/modules/households/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import { withTwoUsers, type SeededUser } from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";

import { getAiSuggestionCandidates } from "./ai-suggestion-candidates";
import { getCategoriesPageProps } from "./categories-page-props";
import { categorizeTransaction } from "./categorization-service";
import { readHouseholdDashboardLines } from "./dashboard-lines";
import {
  countUncategorizedTransactions,
  getGuidedCategorizationProps,
} from "./guided-categorization";
import { getLinkSuggestionsProps } from "./link-suggestions-page-props";
import { getOverviewPageProps } from "./overview-page-props";
import { getTransactionsPageProps } from "./page-props";
import { transactionIdFor } from "./test/transaction-id-for";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const START = "2026-03-10";

function brl(amountCentavos: number): string {
  return formatMoney({ amountCentavos, currency: "BRL" });
}

async function startCalculationsOn(
  db: Database,
  user: SeededUser,
  analysisStart: string | null,
): Promise<void> {
  await db.insert(householdSettings).values({
    householdId: user.session.householdId,
    timeZone: "America/Sao_Paulo",
    reserveMultiple: 6,
    analysisStart,
  });
}

function payment(id: string, date: string, amountCentavos: number, description: string) {
  return seedTransaction({
    providerTransactionId: id,
    date,
    description,
    type: "debit",
    amountCentavos: -amountCentavos,
  });
}

function condo(id: string, date: string, amountCentavos: number) {
  return payment(id, date, amountCentavos, "PIX ENVIADO CONDOMINIO");
}

const CONDO_HISTORY = [
  condo("feb", "2026-02-20", 10000),
  condo("mar-before", "2026-03-09", 20000),
  condo("mar-on", "2026-03-10", 30000),
  condo("apr", "2026-04-20", 40000),
  condo("may", "2026-05-20", 60000),
];

async function seedCondo(db: Database, owner: SeededUser) {
  return seedSyncedConnection(db, owner, {
    household: householdScope(owner.session),
    transactions: CONDO_HISTORY,
  });
}

describe("overview with an analysis start (integration)", () => {
  it("counts the start month from the start day and leaves earlier months out", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedCondo(db, userA);

      const props = await getOverviewPageProps(userA.session, { mes: "2026-03" }, NOW);

      expect(props).toMatchObject({
        month: "2026-03",
        previousMonth: null,
        nextMonth: "2026-04",
        earliestMonth: "2026-03",
        partialStartLabel: "10/03/2026",
        spendingCentavos: 30000,
      });
      expect(props.series.map((point) => point.month)).toEqual(["2026-03"]);
    });
  });

  it("never moves before the first counted month, even from a crafted URL", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedCondo(db, userA);

      const props = await getOverviewPageProps(userA.session, { mes: "2026-01" }, NOW);

      expect(props.month).toBe("2026-03");
    });
  });

  it("averages only complete months and does not flag a later month as partial", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedCondo(db, userA);

      const props = await getOverviewPageProps(userA.session, {}, NOW);

      expect(props.month).toBe("2026-06");
      expect(props.previousMonth).toBe("2026-05");
      expect(props.partialStartLabel).toBeNull();
      expect(props.tiles.averageFixedCost.value).toBe(brl(50000));
      expect(props.series.map((point) => point.month)).toEqual([
        "2026-03",
        "2026-04",
        "2026-05",
        "2026-06",
      ]);
    });
  });

  it("reads another household's start as its own none", async () => {
    await withTwoUsers(async ({ db, userA, userB }) => {
      await startCalculationsOn(db, userA, START);
      await seedCondo(db, userB);

      const props = await getOverviewPageProps(userB.session, { mes: "2026-02" }, NOW);

      expect(props.month).toBe("2026-02");
      expect(props.earliestMonth).toBeNull();
      expect(props.spendingCentavos).toBe(10000);
    });
  });
});

describe("transactions with an analysis start (integration)", () => {
  it("lists earlier transactions but leaves them out of the totals", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedCondo(db, userA);

      const props = await getTransactionsPageProps(userA.session, { mes: "2026-03" }, NOW);

      expect(props.total).toBe(2);
      expect(props.totals.spendingLabel).toBe(brl(30000));
      expect(props.recordOnly).toEqual({ count: 1, startLabel: "10/03/2026", all: false });
    });
  });

  it("words the uncategorized notice from the start only in the period holding it", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          payment("in-march", "2026-03-20", -1000, "COMPRA CARTAO MERCADO"),
          payment("in-april", "2026-04-20", -1000, "COMPRA CARTAO MERCADO"),
        ],
      });

      const march = await getTransactionsPageProps(userA.session, { mes: "2026-03" }, NOW);
      const april = await getTransactionsPageProps(userA.session, { mes: "2026-04" }, NOW);

      expect(march.uncategorized.sinceLabel).toBe("10/03/2026");
      expect(april.uncategorized.sinceLabel).toBeNull();
    });
  });

  it.each([
    { start: null, meta: "Ainda sem histórico de custo fixo." },
    { start: "2026-06-10", meta: "Aguarda o primeiro mês completo." },
    { start: START, meta: "Ainda sem histórico de custo fixo." },
  ])("describes a missing average with start $start", async ({ start, meta }) => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, start);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [payment("in-june", "2026-06-11", -1000, "COMPRA CARTAO MERCADO")],
      });

      const props = await getOverviewPageProps(userA.session, {}, NOW);

      expect(props.tiles.averageFixedCost.meta).toBe(meta);
    });
  });

  it("says when every listed transaction is before the start", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [payment("old", "2026-02-20", 5000, "PIX ENVIADO LOJA XYZ")],
      });

      const props = await getTransactionsPageProps(userA.session, { mes: "2026-02" }, NOW);

      expect(props.total).toBe(1);
      expect(props.totals.spendingLabel).toBe(brl(0));
      expect(props.uncategorized.count).toBe(0);
      expect(props.recordOnly).toEqual({ count: 1, startLabel: "10/03/2026", all: true });
    });
  });

  it("has nothing to say without a start", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await seedCondo(db, userA);

      const props = await getTransactionsPageProps(userA.session, { mes: "2026-03" }, NOW);

      expect(props.totals.spendingLabel).toBe(brl(50000));
      expect(props.recordOnly).toBeNull();
    });
  });

  it("still pairs a transfer whose two legs straddle the start", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        accounts: [
          seedAccount(),
          seedAccount({ providerAccountId: "acc-2", type: "savings", name: "Poupança" }),
        ],
        transactions: [
          payment("leaves", "2026-03-09", 70000, "TRANSFERENCIA"),
          seedTransaction({
            providerTransactionId: "arrives",
            providerAccountId: "acc-2",
            date: "2026-03-10",
            description: "TRANSFERENCIA",
            type: "credit",
            amountCentavos: 70000,
          }),
        ],
      });

      const { rows, earlierRows } = await readHouseholdDashboardLines(
        db,
        householdScope(userA.session),
        "2026-03",
        { timeZone: "America/Sao_Paulo", analysisStart: START },
      );

      expect(rows.map((row) => row.kind)).toEqual(["transfer"]);
      expect(earlierRows.map((row) => row.kind)).toEqual(["transfer"]);
      const overview = await getOverviewPageProps(userA.session, { mes: "2026-03" }, NOW);
      expect(overview.incomeCentavos).toBe(0);
      expect(overview.uncategorized.count).toBe(0);
    });
  });
});

describe("categorization with an analysis start (integration)", () => {
  async function seedPayee(db: Database, owner: SeededUser) {
    return seedSyncedConnection(db, owner, {
      household: householdScope(owner.session),
      transactions: [
        payment("old-categorized", "2026-02-20", 5000, "PIX ENVIADO FULANO DE TAL"),
        payment("old-pending", "2026-03-09", 5000, "PIX ENVIADO BELTRANO SILVA"),
        payment("new-pending", "2026-04-02", 5000, "PIX ENVIADO FULANO DE TAL"),
      ],
    });
  }

  it("offers only counted transactions and still learns from an earlier categorized one", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedPayee(db, userA);
      const oldId = await transactionIdFor(db, "old-categorized");
      const newId = await transactionIdFor(db, "new-pending");
      const outcome = await categorizeTransaction(
        {
          transactionId: oldId,
          subcategory: { type: "product", id: "food.groceries" },
          createRule: "off",
        },
        userA.session,
        db,
      );
      expect(outcome.status).toBe("ok");

      const guided = await getGuidedCategorizationProps(userA.session, NOW);
      const uncategorized = await countUncategorizedTransactions(userA.session, NOW);
      const candidates = await getAiSuggestionCandidates(householdScope(userA.session), {
        now: NOW,
        askedTransactionIds: new Set(),
        limit: 40,
      });

      expect(guided.items.map((item) => item.id)).toEqual([newId]);
      expect(guided.items[0]?.suggestion?.source).toBe("history");
      expect(guided.sinceLabel).toBe("10/03/2026");
      expect(guided.aiPendingCount).toBe(0);
      expect(candidates.groups).toEqual([]);
      expect(uncategorized).toBe(1);
      expect(guided.sinceLabel).toBe("10/03/2026");
    });
  });

  it("suggests no link between transactions before the start", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, START);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [
          payment("charge", "2026-03-09", 4200, "COMPRA LOJA ESTORNADA"),
          seedTransaction({
            providerTransactionId: "reversal",
            date: "2026-03-09",
            description: "ESTORNO LOJA ESTORNADA",
            type: "credit",
            amountCentavos: 4200,
          }),
        ],
      });

      const links = await getLinkSuggestionsProps(userA.session, NOW);

      expect(links.items).toEqual([]);
    });
  });

  it("suggests no recurring fixed cost from transactions before the start", async () => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, "2026-05-01");
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: ["2026-03-05", "2026-04-05", "2026-05-05"].map((date, index) =>
          seedTransaction({
            providerTransactionId: `gym-${String(index)}`,
            date,
            description: "ACADEMIA BAIRRO",
            providerCategory: "Groceries",
            type: "debit",
            amountCentavos: -9000,
          }),
        ),
      });

      const props = await getCategoriesPageProps(userA.session, NOW);

      expect(props.suggestions).toEqual([]);
    });
  });

  it.each([
    { start: null, label: "dezembro de 2025" },
    { start: "2025-10-10", label: "dezembro de 2025" },
    { start: "2025-12-10", label: "10/12/2025" },
    { start: "2026-03-01", label: "março de 2026" },
  ])("labels the window as $label with start $start", async ({ start, label }) => {
    await withTwoUsers(async ({ db, userA }) => {
      await startCalculationsOn(db, userA, start);
      await seedSyncedConnection(db, userA, {
        household: householdScope(userA.session),
        transactions: [payment("in-june", "2026-06-11", -1000, "COMPRA CARTAO MERCADO")],
      });

      const guided = await getGuidedCategorizationProps(userA.session, NOW);

      expect(guided.sinceLabel).toBe(label);
    });
  });
});
