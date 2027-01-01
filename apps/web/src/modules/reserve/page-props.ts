import {
  averageFixedCost,
  averagesBasis,
  computeReserveCoverage,
  computeReserveTarget,
  DEFAULT_RESERVE_MULTIPLE,
  earliestStart,
  formatMoney,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  localDateOf,
  reserveNoticeOutdated,
  yearMonthOf,
  type AverageFixedCostMonth,
  type ReserveMarketRates,
  type ReserveTarget,
  type YearMonth,
} from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import {
  canManageHouseholdSettings,
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  getViewerRole,
  householdScope,
  type HouseholdScope,
  type HouseholdSession,
} from "@/modules/households";
import {
  householdHasAccounts,
  readCalculationStarts,
  readHouseholdDashboardLines,
} from "@/modules/ledger";
import { getLatestIndicators, type LatestIndicators } from "@/modules/market-data";

import { formatIsoDate } from "@/lib/format-date";
import { interpolate, interpolateAll } from "@/lib/interpolate";
import { getDb, type Database } from "@/platform/db/client";
import type { StatTileView } from "@/ui/stat-tile";
import {
  buildCoverageTile,
  buildCoverageView,
  buildCurrentReserveTile,
  buildPlacementViews,
  INSTITUTION_OPTIONS,
  type InstitutionOption,
  type PlacementRankingView,
  type ReserveCoverageView,
  type ReservePositionView,
} from "./placement-views";
import { peopleHash } from "./people-hash";
import {
  createReserveMarkRepository,
  createReserveTargetNoticeRepository,
  createReserveTargetRecordRepository,
  type ReservePositionRow,
} from "./repository";
import { t } from "./strings";

export type { StatTileView };
export type {
  ExcludedPlacementView,
  InstitutionOption,
  PlacementRankingView,
  PlacementRowView,
  ReserveCoverageView,
  ReserveMarkEdit,
  ReservePositionView,
} from "./placement-views";

export type MonthlyFixedCostRow = { monthLabel: string; amountLabel: string | null };

export type ReserveNoticeView = { id: string; message: string };

export type ReservePageProps = {
  householdId: string;
  monthLabel: string;
  multiple: number;
  canManage: boolean;
  hasAccounts: boolean;
  hasHistory: boolean;
  awaitingSinceLabel: string | null;
  headline: string;
  tiles: {
    target: StatTileView;
    averageFixedCost: StatTileView;
    currentReserve: StatTileView;
    coverage: StatTileView;
  } | null;
  coverage: ReserveCoverageView | null;
  monthlyFixedCosts: MonthlyFixedCostRow[];
  notice: ReserveNoticeView | null;
  positions: ReservePositionView[];
  ranking: PlacementRankingView | null;
  institutionOptions: InstitutionOption[];
};

function joinMonthLabels(months: readonly YearMonth[]): string {
  const labels = months.map(formatYearMonth);
  if (labels.length <= 1) {
    return labels[0] ?? "";
  }
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1] ?? ""}`;
}

function targetTile(target: ReserveTarget): StatTileView {
  return {
    label: t.tiles.target,
    value: formatMoney({ amountCentavos: target.targetCentavos, currency: HOUSEHOLD_CURRENCY }),
    meta: interpolate(t.tiles.targetMeta, "{multiple}", String(target.multiple)),
  };
}

function averageFixedCostTile(
  target: ReserveTarget,
  monthsUsed: readonly YearMonth[],
  previousGroup: boolean,
): StatTileView {
  const tile = averageOverMonthsTile(target, monthsUsed);
  return previousGroup && tile.meta !== null
    ? { ...tile, meta: interpolate(t.tiles.averageFixedCostPreviousGroup, "{meta}", tile.meta) }
    : tile;
}

function averageOverMonthsTile(
  target: ReserveTarget,
  monthsUsed: readonly YearMonth[],
): StatTileView {
  const value = formatMoney({
    amountCentavos: target.averageFixedCostCentavos,
    currency: HOUSEHOLD_CURRENCY,
  });
  if (target.isEstimate) {
    return {
      label: t.tiles.averageFixedCost,
      value,
      meta: interpolate(t.tiles.averageFixedCostEstimate, "{months}", joinMonthLabels(monthsUsed)),
    };
  }
  if (target.monthsUsedCount === 6) {
    return { label: t.tiles.averageFixedCost, value, meta: t.tiles.averageFixedCostFull };
  }
  return {
    label: t.tiles.averageFixedCost,
    value,
    meta: interpolate(t.tiles.averageFixedCostPartial, "{months}", joinMonthLabels(monthsUsed)),
  };
}

function marketRates(indicators: LatestIndicators): ReserveMarketRates {
  return {
    cdiAnnualPpm: indicators.cdiAnnual?.ratePpm ?? null,
    selicAnnualPpm: indicators.selicAnnual?.ratePpm ?? null,
    selicTargetPpm: indicators.selicTarget?.ratePpm ?? null,
    ipca12MonthPpm: indicators.ipca12Month?.ratePpm ?? null,
  };
}

function monthlyFixedCostRows(months: readonly AverageFixedCostMonth[]): MonthlyFixedCostRow[] {
  return months.map((entry) => ({
    monthLabel: formatYearMonth(entry.month),
    amountLabel:
      entry.fixedCentavos === null
        ? null
        : formatMoney({ amountCentavos: entry.fixedCentavos, currency: HOUSEHOLD_CURRENCY }),
  }));
}

function headlineFor(target: ReserveTarget): string {
  const amount = formatMoney({
    amountCentavos: target.targetCentavos,
    currency: HOUSEHOLD_CURRENCY,
  });
  return target.isEstimate
    ? interpolate(t.headline.estimate, "{amount}", amount)
    : interpolate(t.headline.target, "{amount}", amount);
}

// A notice computed from another basis than today's no longer says anything.
async function noticeView(
  scope: HouseholdScope,
  db: Database,
  month: YearMonth,
): Promise<ReserveNoticeView | null> {
  const notice = await createReserveTargetNoticeRepository(scope).getUndismissed(db);
  if (!notice) return null;
  const [record, starts] = await Promise.all([
    createReserveTargetRecordRepository(scope).getByMonth(db, notice.closedMonth),
    readCalculationStarts(db, scope),
  ]);
  if (!record) return null;
  const basis = averagesBasis(starts, month);
  const outdated = reserveNoticeOutdated({
    previousAnalysisStart: record.analysisStart,
    currentAnalysisStart: basis ? basis.start : starts.householdStart,
    previousPeopleHash: record.analysisPeopleHash,
    currentPeopleHash: peopleHash(starts),
    hasOwnStarts: starts.hasOwnStarts,
  });
  if (outdated) return null;
  return {
    id: notice.id,
    message: interpolateAll(t.notice.message, {
      from: formatMoney({
        amountCentavos: notice.previousTargetCentavos,
        currency: HOUSEHOLD_CURRENCY,
      }),
      to: formatMoney({ amountCentavos: notice.newTargetCentavos, currency: HOUSEHOLD_CURRENCY }),
      month: formatYearMonth(notice.closedMonth),
    }),
  };
}

export type ReserveNoticeBannerProps = { message: string } | null;

// The compact notice rendered at the top of Visão geral (point 8 of the
// ticket): the ledger slice composes this, never importing the reserve
// slice itself, so the dependency only ever runs app -> reserve, app ->
// ledger, never ledger -> reserve.
export async function getReserveNoticeBannerProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<ReserveNoticeBannerProps> {
  const db = getDb();
  const scope = householdScope(session);
  const settings = await getHouseholdSettings(scope, db);
  const month = yearMonthOf(now, settings?.timeZone ?? DEFAULT_TIME_ZONE);
  const notice = await noticeView(scope, db, month);
  return notice ? { message: notice.message } : null;
}

// Everything the Reserva page renders, so the page stays a composition of
// this slice's components (ADR-0011). Reads LIVE numbers through the same
// window and the same read path the month-close job and the Visão geral
// tile use (readHouseholdDashboardLines, packages/core's averageFixedCost),
// so the three can never disagree; the recorded table only backs the
// notice, never the numbers shown here. The audit write (ADR-0008, amended
// 2026-10-03 #27) happens only after the read succeeds, not concurrently
// with it: a failed read records nothing, and a failed write still fails
// this call.
export async function getReservePageProps(
  session: HouseholdSession,
  now: Date = new Date(),
): Promise<ReservePageProps> {
  const db = getDb();
  const viewerRole = await getViewerRole(session, db);
  const props = await buildReservePageProps(householdScope(session), {
    now,
    canManage: canManageHouseholdSettings(viewerRole),
  });
  await recordFinancialDataAccess(session, "reserve");
  return props;
}

export async function buildReservePageProps(
  scope: HouseholdScope,
  options: { now: Date; canManage: boolean },
): Promise<ReservePageProps> {
  const db = getDb();
  const { now, canManage } = options;

  const [settings, hasAccounts] = await Promise.all([
    getHouseholdSettings(scope, db),
    householdHasAccounts(db, scope),
  ]);
  const timeZone = settings?.timeZone ?? DEFAULT_TIME_ZONE;
  const multiple = settings?.reserveMultiple ?? DEFAULT_RESERVE_MULTIPLE;
  const month = yearMonthOf(now, timeZone);
  const notice = await noticeView(scope, db, month);
  const base = {
    householdId: scope.householdId,
    monthLabel: formatYearMonth(month),
    multiple,
    canManage,
    hasAccounts,
    notice,
    institutionOptions: INSTITUTION_OPTIONS,
    awaitingSinceLabel: null,
  };

  if (!hasAccounts) {
    return {
      ...base,
      hasHistory: false,
      headline: t.headline.noAccounts,
      tiles: null,
      coverage: null,
      monthlyFixedCosts: [],
      positions: [],
      ranking: null,
    };
  }

  const marksRepository = createReserveMarkRepository(scope);
  const [{ lines, starts }, positionRows, holderEvidence, indicators] = await Promise.all([
    readHouseholdDashboardLines(db, scope, month, { timeZone }),
    marksRepository.listPositions(db),
    marksRepository.listHolderEvidence(db),
    getLatestIndicators(db),
  ]);
  const { positions, ranking } = buildPlacementViews(
    positionRows,
    marketRates(indicators),
    localDateOf(now, timeZone),
    holderEvidence,
  );
  const detail = averageFixedCost({ month, lines, starts });
  const monthlyFixedCosts = monthlyFixedCostRows(detail.months);

  if (detail.average === null) {
    const earliest = earliestStart(starts);
    const awaitingSinceLabel =
      detail.basis === null && earliest !== null ? formatIsoDate(earliest) : null;
    return {
      ...base,
      awaitingSinceLabel,
      hasHistory: false,
      headline: awaitingSinceLabel === null ? t.headline.noHistory : t.headline.awaitingFullMonth,
      tiles: null,
      coverage: null,
      monthlyFixedCosts,
      positions,
      ranking,
    };
  }

  const target = computeReserveTarget(detail.average, multiple);
  const reserveRows = positionRows.filter(
    (row: ReservePositionRow) => row.isReserve && row.currency === HOUSEHOLD_CURRENCY,
  );
  const coverage = computeReserveCoverage({
    reservePositions: reserveRows,
    targetCentavos: target.targetCentavos,
    averageFixedCostCentavos: target.averageFixedCostCentavos,
  });
  const coverageView = buildCoverageView(coverage, target.targetCentavos);
  const marks = {
    counted: reserveRows.length,
    marked: positionRows.filter((row) => row.isReserve).length,
  };

  return {
    ...base,
    hasHistory: true,
    headline: headlineFor(target),
    tiles: {
      target: targetTile(target),
      averageFixedCost: averageFixedCostTile(
        target,
        detail.average.monthsUsed,
        detail.basis?.previousGroup ?? false,
      ),
      currentReserve: buildCurrentReserveTile(coverage, marks),
      coverage: buildCoverageTile(coverageView, marks),
    },
    coverage: reserveRows.length === 0 || target.targetCentavos <= 0 ? null : coverageView,
    monthlyFixedCosts,
    positions,
    ranking,
  };
}
