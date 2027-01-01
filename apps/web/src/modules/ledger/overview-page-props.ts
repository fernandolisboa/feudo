import {
  buildLedgerDashboard,
  earliestStart,
  partialStartMonth,
  firstCountedMonth,
  reportedStart,
  type ReportedStart,
  sharedStart,
  startsInMonth,
  formatBasisPointsPercent,
  formatCompactReais,
  formatMoney,
  formatShortMonth,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  localDateOf,
  shiftYearMonth,
  splitScheduled,
  summarizeScheduled,
  summarizeUncategorized,
  yearMonthDayRange,
  yearMonthOf,
  type AverageFixedCost,
  type AveragesBasis,
  type CategorySpending,
  type MonthlyPoint,
  type MonthTotals,
  type ScheduledSummary,
  type YearMonth,
} from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import { formatIsoDate } from "@/lib/format-date";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { getDb } from "@/platform/db/client";
import type { HouseholdScope, HouseholdSession } from "@/modules/households";
import { DEFAULT_TIME_ZONE, getHouseholdSettings, householdScope } from "@/modules/households";
import type { StatTileView } from "@/ui/stat-tile";

import { readCalculationStarts, type HouseholdStarts } from "./calculation-starts";
import { readHouseholdDashboardLines, toDashboardLines } from "./dashboard-lines";
import { createHouseholdLedgerRepository } from "./repository";
import { t } from "./strings";
import { needsUncategorizedList } from "./uncategorized-action";
import { overviewSearchParamsSchema, type OverviewSearchParams } from "./validation";

export type { StatTileView };

export type CategoryBarView = { key: string; label: string; amountLabel: string; fraction: number };

export type MonthlyBarPointView = {
  month: YearMonth;
  shortLabel: string;
  monthLabel: string;
  incomeCentavos: number;
  spendingCentavos: number;
  incomeAmountLabel: string;
  spendingAmountLabel: string;
  incomeCompactLabel: string;
  spendingCompactLabel: string;
};

export type ScheduledView = {
  count: number;
  outgoingLabel: string | null;
  incomingLabel: string | null;
  otherCurrenciesScheduled: boolean;
};

export type OverviewPageProps = {
  month: YearMonth;
  monthLabel: string;
  previousMonth: YearMonth | null;
  nextMonth: YearMonth | null;
  latestMonth: YearMonth;
  earliestMonth: YearMonth | null;
  // The one date quoted to the analyst, and what it is the start of.
  analysisStart: string | null;
  analysisStartScope: ReportedStart["scope"];
  // The average fixed cost of this month counts from another date than that one.
  averageDatedApart: boolean;
  startNotice: string | null;
  hasAccounts: boolean;
  inProgress: boolean;
  incomeCentavos: number;
  spendingCentavos: number;
  savingsRateBasisPoints: number | null;
  uncategorized: { count: number; amountLabel: string; needsList: boolean };
  scheduled: ScheduledView;
  hasOtherCurrencyRows: boolean;
  tiles: {
    income: StatTileView;
    spending: StatTileView;
    savingsRate: StatTileView;
    averageFixedCost: StatTileView;
  };
  categorySpending: CategoryBarView[];
  series: MonthlyBarPointView[];
};

function joinWithAnd(items: readonly string[]): string {
  if (items.length <= 1) {
    return items[0] ?? "";
  }
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1] ?? ""}`;
}

function incomeTile(totals: MonthTotals): StatTileView {
  return {
    label: t.overview.tiles.income,
    value: formatMoney({ amountCentavos: totals.incomeCentavos, currency: HOUSEHOLD_CURRENCY }),
    meta: null,
  };
}

function spendingTile(totals: MonthTotals): StatTileView {
  return {
    label: t.overview.tiles.spending,
    value: formatMoney({ amountCentavos: totals.spendingCentavos, currency: HOUSEHOLD_CURRENCY }),
    meta: interpolateAll(t.overview.tiles.spendingMeta, {
      fixed: formatMoney({ amountCentavos: totals.fixedCentavos, currency: HOUSEHOLD_CURRENCY }),
      variable: formatMoney({
        amountCentavos: totals.variableCentavos,
        currency: HOUSEHOLD_CURRENCY,
      }),
    }),
  };
}

function savingsRateTile(basisPoints: number | null): StatTileView {
  if (basisPoints === null) {
    return {
      label: t.overview.tiles.savingsRate,
      value: "—",
      meta: t.overview.tiles.savingsRateNoIncome,
    };
  }
  return {
    label: t.overview.tiles.savingsRate,
    value: formatBasisPointsPercent(basisPoints),
    meta: null,
  };
}

function averageFixedCostTile(
  average: AverageFixedCost | null,
  basis: AveragesBasis | null,
): StatTileView {
  const awaitingFullMonth = basis === null;
  if (average === null) {
    return {
      label: t.overview.tiles.averageFixedCost,
      value: "—",
      meta: awaitingFullMonth
        ? t.overview.tiles.averageFixedCostAwaiting
        : t.overview.tiles.averageFixedCostNoHistory,
    };
  }
  const value = formatMoney({
    amountCentavos: average.averageCentavos,
    currency: HOUSEHOLD_CURRENCY,
  });
  const meta = average.isEstimate
    ? interpolate(
        t.overview.tiles.averageFixedCostEstimate,
        "{months}",
        joinWithAnd(average.monthsUsed.map(formatYearMonth)),
      )
    : interpolate(
        t.overview.tiles.averageFixedCostAverage,
        "{count}",
        String(average.monthsUsed.length),
      );
  return {
    label: t.overview.tiles.averageFixedCost,
    value,
    meta: basis?.previousGroup
      ? interpolate(t.overview.tiles.averageFixedCostPreviousGroup, "{meta}", meta)
      : meta,
  };
}

function categoryBars(spendingByCategory: readonly CategorySpending[]): CategoryBarView[] {
  const max = spendingByCategory.reduce((top, item) => Math.max(top, item.spendingCentavos), 0);
  return spendingByCategory.map((item) => ({
    key: item.categoryId,
    label: t.categories[item.categoryId],
    amountLabel: formatMoney({
      amountCentavos: item.spendingCentavos,
      currency: HOUSEHOLD_CURRENCY,
    }),
    fraction: max > 0 ? item.spendingCentavos / max : 0,
  }));
}

function seriesPoints(series: readonly MonthlyPoint[]): MonthlyBarPointView[] {
  return series.map((point) => ({
    month: point.month,
    shortLabel: formatShortMonth(point.month),
    monthLabel: formatYearMonth(point.month),
    incomeCentavos: point.incomeCentavos,
    spendingCentavos: point.spendingCentavos,
    incomeAmountLabel: formatMoney({
      amountCentavos: point.incomeCentavos,
      currency: HOUSEHOLD_CURRENCY,
    }),
    spendingAmountLabel: formatMoney({
      amountCentavos: point.spendingCentavos,
      currency: HOUSEHOLD_CURRENCY,
    }),
    incomeCompactLabel: formatCompactReais(point.incomeCentavos),
    spendingCompactLabel: formatCompactReais(point.spendingCentavos),
  }));
}

function scheduledView(
  { count, outgoingCentavos, incomingCentavos }: ScheduledSummary,
  otherCurrencies: ScheduledSummary,
): ScheduledView {
  const label = (amountCentavos: number) =>
    amountCentavos === 0 ? null : formatMoney({ amountCentavos, currency: HOUSEHOLD_CURRENCY });
  return {
    count,
    outgoingLabel: label(outgoingCentavos),
    incomingLabel: label(incomingCentavos),
    otherCurrenciesScheduled: otherCurrencies.count > 0,
  };
}

function clampMonth(month: YearMonth, earliest: YearMonth | null, latest: YearMonth): YearMonth {
  const notBefore = earliest !== null && month < earliest ? earliest : month;
  return notBefore > latest ? latest : notBefore;
}

// With one start for everyone, only a month counted from its middle says so.
// With different ones, the month a person starts in names them and the day.
function startNotice(month: YearMonth, starts: HouseholdStarts): string | null {
  const shared = sharedStart(starts);
  if (!shared.differ) {
    if (shared.start === null || month !== partialStartMonth(shared.start)) return null;
    return interpolate(t.overview.partialStart, "{date}", formatIsoDate(shared.start));
  }
  const sentences = startsInMonth(starts, month).map(({ start, userIds }) => {
    const names = userIds
      .map((userId) => starts.names.get(userId) ?? "")
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    const copy = names.length === 1 ? t.overview.personStarts : t.overview.peopleStart;
    return interpolateAll(copy, { names: joinWithAnd(names), date: formatIsoDate(start) });
  });
  return sentences.length === 0 ? null : `${sentences.join(" · ")}.`;
}

// Everything / renders above the accounts table, so the page stays a
// composition of this slice's components (ADR-0011). The month defaults to
// today's in the household's time zone and never moves past it, nor before
// the earliest start's month, even from a crafted URL. Reads once, through readHouseholdDashboardLines — the same
// entry point the Reserva page and the reserve month-close job call, so the
// three can never disagree over dashboardMonthRange's window (the current
// month plus the six months behind it) — then hands the lines to
// packages/core's buildLedgerDashboard: every number on this page is
// computed there, never guessed at in this file. The audit write (ADR-0008,
// amended 2026-10-03 #27) happens only after the read succeeds, not
// concurrently with it: a failed read records nothing, and a failed write
// still fails this call.
export async function getOverviewPageProps(
  session: HouseholdSession,
  searchParams: OverviewSearchParams,
  now: Date = new Date(),
): Promise<OverviewPageProps> {
  const props = await buildOverviewPageProps(householdScope(session), searchParams, now);
  await recordFinancialDataAccess(session, "overview");
  return props;
}

export async function buildOverviewPageProps(
  scope: HouseholdScope,
  searchParams: OverviewSearchParams,
  now: Date,
): Promise<OverviewPageProps> {
  const db = getDb();
  const repository = createHouseholdLedgerRepository(scope);
  const params = overviewSearchParamsSchema.parse(searchParams);

  const [settings, accounts, starts] = await Promise.all([
    getHouseholdSettings(scope, db),
    repository.listAccounts(db),
    readCalculationStarts(db, scope),
  ]);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const currentMonth = yearMonthOf(now, timeZone);
  const earliest = earliestStart(starts);
  const earliestMonth = earliest === null ? null : firstCountedMonth(earliest);
  const month = clampMonth(params.mes ?? currentMonth, earliestMonth, currentMonth);

  const { kinds, rows } = await readHouseholdDashboardLines(db, scope, month, { timeZone });
  const { posted, scheduled } = splitScheduled(rows, localDateOf(now, timeZone));
  const dashboard = buildLedgerDashboard({
    month,
    lines: toDashboardLines(posted, kinds),
    starts,
  });

  const monthDays = yearMonthDayRange(month);
  const monthRows = rows.filter((row) => row.date >= monthDays.from && row.date <= monthDays.to);
  // The uncategorized notice counts the same rows the tiles above it do: a
  // foreign-currency row is neither in nor out of these numbers, it simply
  // does not belong to them (ADR-0002), so it stays out of the count too.
  const householdCurrencyMonthRows = posted.filter(
    (row) =>
      row.date >= monthDays.from && row.date <= monthDays.to && row.currency === HOUSEHOLD_CURRENCY,
  );
  const hasOtherCurrencyRows = monthRows.some((row) => row.currency !== HOUSEHOLD_CURRENCY);
  const uncategorizedSummary = summarizeUncategorized(
    householdCurrencyMonthRows.map((row) => ({
      categorization: row.categorization,
      amount: { amountCentavos: row.amountCentavos, currency: row.currency },
    })),
  );

  const reported = reportedStart(starts, currentMonth);

  return {
    month,
    monthLabel: formatYearMonth(month),
    previousMonth:
      earliestMonth !== null && month <= earliestMonth ? null : shiftYearMonth(month, -1),
    nextMonth: month < currentMonth ? shiftYearMonth(month, 1) : null,
    latestMonth: currentMonth,
    earliestMonth,
    analysisStart: reported.start,
    analysisStartScope: reported.scope,
    averageDatedApart:
      dashboard.averagesBasis !== null && dashboard.averagesBasis.start !== reported.start,
    startNotice: startNotice(month, starts),
    hasAccounts: accounts.length > 0,
    inProgress: month === currentMonth,
    incomeCentavos: dashboard.totals.incomeCentavos,
    spendingCentavos: dashboard.totals.spendingCentavos,
    savingsRateBasisPoints: dashboard.savingsRateBasisPoints,
    uncategorized: {
      count: uncategorizedSummary.count,
      amountLabel: uncategorizedSummary.totals.map(formatMoney).join(" + "),
      needsList: needsUncategorizedList({
        scopeStart: monthDays.from,
        currentMonth,
        currencies: uncategorizedSummary.totals.map((total) => total.currency),
      }),
    },
    scheduled: scheduledView(
      summarizeScheduled(scheduled.filter((row) => row.currency === HOUSEHOLD_CURRENCY)),
      summarizeScheduled(scheduled.filter((row) => row.currency !== HOUSEHOLD_CURRENCY)),
    ),
    hasOtherCurrencyRows,
    tiles: {
      income: incomeTile(dashboard.totals),
      spending: spendingTile(dashboard.totals),
      savingsRate: savingsRateTile(dashboard.savingsRateBasisPoints),
      averageFixedCost: averageFixedCostTile(dashboard.averageFixedCost, dashboard.averagesBasis),
    },
    categorySpending: categoryBars(dashboard.spendingByCategory),
    series: seriesPoints(dashboard.series),
  };
}
