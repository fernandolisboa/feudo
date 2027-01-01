import { formatMoney, formatYearMonth, parseYearMonth, type YearMonth } from "@feudo/core";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member } from "@/modules/auth/schema";
import { householdScope, type HouseholdScope } from "@/modules/households";
import { householdSettings, memberAnalysisStart } from "@/modules/households/schema";
import { readHouseholdDashboardLines } from "@/modules/ledger";
import {
  moveSeededAccount,
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import {
  joinHousehold,
  seedHousehold,
  seedUser,
  withTwoUsers,
  type SeededUser,
} from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";

import { getReservePageProps } from "./page-props";
import {
  createReserveTargetNoticeRepository,
  createReserveTargetRecordRepository,
} from "./repository";
import { closeReserveTargetMonthForHousehold } from "./service";

const HOUSEHOLD_START = "2026-07-14";
const CAIO_START = "2026-10-10";
const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
const ITEMS = {
  Ana: "11111111-1111-4111-8111-111111111111",
  Bia: "22222222-2222-4222-8222-222222222222",
  Caio: "33333333-3333-4333-8333-333333333333",
};

type Name = keyof typeof ITEMS;

// Each month close runs on the second day of the month after the one it closes.
function closingIn(month: string): Date {
  return new Date(`${month}-02T12:00:00.000Z`);
}

function money(amountCentavos: number): string {
  return formatMoney({ amountCentavos, currency: "BRL" });
}

type Household = {
  db: Database;
  scope: HouseholdScope;
  ana: SeededUser;
  connect: (
    name: Name,
    monthly: Record<string, number>,
    transfers?: [date: string, amountCentavos: number][],
  ) => Promise<string>;
  caioTakesAway: (accountId: string) => Promise<void>;
  ownStart: (name: Name, date: string | null) => Promise<void>;
};

async function withHousehold(
  householdStart: string | null,
  run: (household: Household) => Promise<void>,
): Promise<void> {
  await withTwoUsers(async ({ db, userA, householdA }) => {
    await db.insert(householdSettings).values({
      householdId: householdA,
      timeZone: "America/Sao_Paulo",
      reserveMultiple: 6,
      analysisStart: householdStart,
    });
    const people: Record<Name, SeededUser> = {
      Ana: userA,
      Bia: await seedUser(db, "Bia", householdA, "member"),
      Caio: await seedUser(db, "Caio", householdA, "member"),
    };
    const scope = householdScope(userA.session);

    await run({
      db,
      scope,
      ana: userA,
      async caioTakesAway(accountId) {
        const elsewhere = await seedHousehold(db, "Caio's own");
        await seedUser(db, "Duda", elsewhere);
        await joinHousehold(db, people.Caio.id, elsewhere);
        expect(await moveSeededAccount(db, people.Caio, accountId, elsewhere)).toBe("ok");
      },
      async connect(name, monthly, transfers = []) {
        const providerAccountId = `acc-${name}`;
        const { accountIdsByProvider } = await seedSyncedConnection(db, people[name], {
          household: scope,
          itemId: ITEMS[name],
          institutionName: `Banco ${name}`,
          accounts: [
            seedAccount({
              providerAccountId,
              providerItemId: ITEMS[name],
              name: `Conta ${name}`,
              balanceCentavos: ITEMS[name].charCodeAt(0),
            }),
          ],
          transactions: [
            ...Object.entries(monthly).map(([month, amountCentavos]) =>
              seedTransaction({
                providerTransactionId: `condo-${name}-${month}`,
                providerAccountId,
                date: `${month}-${name === "Caio" ? "05" : "08"}`,
                description: "PIX ENVIADO CONDOMINIO",
                type: "debit",
                amountCentavos: -amountCentavos,
              }),
            ),
            ...transfers.map(([date, amountCentavos]) =>
              seedTransaction({
                providerTransactionId: `pix-${name}-${date}`,
                providerAccountId,
                date,
                description: "PIX",
                type: amountCentavos < 0 ? "debit" : "credit",
                amountCentavos,
              }),
            ),
          ],
        });
        return accountIdsByProvider.get(providerAccountId) ?? "";
      },
      async ownStart(name, date) {
        const [row] = await db
          .select({ id: member.id })
          .from(member)
          .where(and(eq(member.userId, people[name].id), eq(member.organizationId, householdA)));
        if (date === null) {
          await db
            .delete(memberAnalysisStart)
            .where(eq(memberAnalysisStart.memberId, row?.id ?? ""));
          return;
        }
        await db
          .insert(memberAnalysisStart)
          .values({ householdId: householdA, memberId: row?.id ?? "", analysisStart: date })
          .onConflictDoUpdate({
            target: [memberAnalysisStart.householdId, memberAnalysisStart.memberId],
            set: { analysisStart: date },
          });
      },
    });
  });
}

function every(amountCentavos: number, months: string[] = MONTHS): Record<string, number> {
  return Object.fromEntries(months.map((month) => [month, amountCentavos]));
}

const CAIO_SPENDING = {
  ...every(300_000, MONTHS.slice(0, 4)),
  ...every(200_000, MONTHS.slice(4)),
};

async function workedExample(household: Household): Promise<void> {
  await household.connect("Ana", every(400_000));
  await household.connect("Bia", every(200_000));
  await household.connect("Caio", CAIO_SPENDING);
  await household.ownStart("Caio", CAIO_START);
}

function recordOf(household: Household, month: string) {
  return createReserveTargetRecordRepository(household.scope).getByMonth(
    household.db,
    parseYearMonth(month),
  );
}

describe("reserve target with a calculation start per person (integration)", () => {
  it("averages everyone's November and December in January 2027", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      await workedExample(household);

      const props = await getReservePageProps(household.ana.session, closingIn("2027-01"));

      expect(props.tiles?.target.value).toBe(money(4_800_000));
      expect(props.tiles?.averageFixedCost.value).toBe(money(800_000));
      expect(props.tiles?.averageFixedCost.meta).toContain(
        formatYearMonth(parseYearMonth("2026-11")),
      );
      expect(props.tiles?.averageFixedCost.meta).not.toContain("grupo anterior");
    });
  });

  it("keeps Ana and Bia's average in November 2026 and says it is the previous group's", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      await workedExample(household);

      const props = await getReservePageProps(household.ana.session, closingIn("2026-11"));

      expect(props.tiles?.target.value).toBe(money(3_600_000));
      expect(props.tiles?.averageFixedCost.value).toBe(money(600_000));
      expect(props.tiles?.averageFixedCost.meta).toContain("ainda do grupo anterior");
    });
  });

  it("records the basis start and does not notify when the group changes", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      await workedExample(household);

      const october = await closeReserveTargetMonthForHousehold(
        household.db,
        household.scope,
        closingIn("2026-11"),
      );
      const november = await closeReserveTargetMonthForHousehold(
        household.db,
        household.scope,
        closingIn("2026-12"),
      );

      expect(october).toMatchObject({ status: "recorded", notified: false });
      expect(november).toMatchObject({ status: "recorded", notified: false });
      expect(await recordOf(household, "2026-10")).toMatchObject({
        analysisStart: HOUSEHOLD_START,
        targetCentavos: 3_600_000,
      });
      expect(await recordOf(household, "2026-11")).toMatchObject({
        analysisStart: CAIO_START,
        targetCentavos: 4_800_000,
      });
    });
  });

  it("makes a transfer from Ana to Caio internal only once both count", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      await household.connect("Ana", every(400_000), [
        ["2026-09-10", -50_000],
        ["2026-11-10", -70_000],
      ]);
      await household.connect("Caio", CAIO_SPENDING, [
        ["2026-09-10", 50_000],
        ["2026-11-10", 70_000],
      ]);
      await household.ownStart("Caio", CAIO_START);

      const { lines } = await readHouseholdDashboardLines(
        household.db,
        household.scope,
        parseYearMonth("2027-01"),
        { timeZone: "America/Sao_Paulo" },
      );
      const kindsOf = (month: YearMonth, magnitude: number) =>
        lines
          .filter((line) => line.month === month && Math.abs(line.amountCentavos) === magnitude)
          .map((line) => line.kind);

      expect(kindsOf(parseYearMonth("2026-09"), 50_000)).toEqual([null]);
      expect(kindsOf(parseYearMonth("2026-11"), 70_000)).toEqual(["transfer", "transfer"]);
    });
  });

  it.each([
    ["a person connects an account", "enters"],
    ["a person's account leaves the household", "leaves"],
  ] as const)("raises no notice by itself when %s", async (_, direction) => {
    await withHousehold(null, async (household) => {
      const { db, scope, ana } = household;
      await household.connect("Ana", every(400_000));
      await household.connect("Bia", every(200_000));
      const caio = direction === "leaves" ? await household.connect("Caio", every(300_000)) : null;
      await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-11"));

      if (caio === null) {
        await household.connect("Caio", every(300_000));
      } else {
        await household.caioTakesAway(caio);
      }
      const outcome = await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-12"));

      expect(outcome).toMatchObject({ status: "recorded", notified: false });
      expect((await getReservePageProps(ana.session, closingIn("2026-12"))).notice).toBeNull();
    });
  });

  it.each([
    ["set", null, "2026-09-10"],
    ["changed", "2026-09-10", "2026-10-10"],
    ["cleared", "2026-09-10", null],
  ] as const)("raises no notice by itself when a date is %s", async (_, before, after) => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      const { db, scope } = household;
      await household.connect("Ana", every(400_000));
      await household.connect("Caio", every(900_000, MONTHS.slice(0, 4)));
      if (before !== null) await household.ownStart("Caio", before);
      await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-11"));

      await household.ownStart("Caio", after);
      const outcome = await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-12"));

      expect(outcome).toMatchObject({ status: "recorded", notified: false });
      const first = await recordOf(household, "2026-10");
      const second = await recordOf(household, "2026-11");
      const moved = Math.abs((second?.targetCentavos ?? 0) - (first?.targetCentavos ?? 0));
      expect(moved).toBeGreaterThan((first?.targetCentavos ?? 0) / 10);
      expect(await createReserveTargetNoticeRepository(scope).getUndismissed(db)).toBeUndefined();
    });
  });

  it("still notifies a real change in spending by the same people", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      const { db, scope, ana } = household;
      await household.connect("Ana", { ...every(400_000), "2026-11": 900_000 });
      await household.connect("Caio", every(200_000));
      await household.ownStart("Caio", "2026-08-10");
      await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-11"));

      const outcome = await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-12"));

      expect(outcome).toMatchObject({ status: "recorded", notified: true });
      expect((await getReservePageProps(ana.session, closingIn("2026-12"))).notice).not.toBeNull();

      await household.ownStart("Caio", "2026-08-11");
      expect((await getReservePageProps(ana.session, closingIn("2026-12"))).notice).toBeNull();
    });
  });

  it("keeps a raised notice when a person connects an account and nobody has a date of their own", async () => {
    await withHousehold(HOUSEHOLD_START, async (household) => {
      const { db, scope, ana } = household;
      await household.connect("Ana", { ...every(400_000), "2026-11": 900_000 });
      await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-11"));
      await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-12"));

      await household.connect("Caio", every(200_000));

      expect((await getReservePageProps(ana.session, closingIn("2026-12"))).notice).not.toBeNull();
    });
  });

  it("does not notify against a record from before this change once someone has a date", async () => {
    await withHousehold(null, async (household) => {
      const { db, scope } = household;
      await household.connect("Ana", every(400_000));
      await household.connect("Bia", every(200_000, ["2026-11"]));
      await createReserveTargetRecordRepository(scope).insert(db, {
        closedMonth: parseYearMonth("2026-09"),
        averageFixedCostCentavos: 100_000,
        monthsUsed: 2,
        isEstimate: true,
        reserveMultiple: 6,
        targetCentavos: 600_000,
        currency: "BRL",
        analysisStart: null,
        analysisPeopleHash: null,
      });
      await household.ownStart("Bia", "2026-10-05");

      const outcome = await closeReserveTargetMonthForHousehold(db, scope, closingIn("2026-11"));

      expect(outcome).toMatchObject({ status: "recorded", notified: false });
    });
  });
});
