import {
  formatBasisPointsPercent,
  formatMoney,
  HOUSEHOLD_CURRENCY,
  rankReservePlacements,
  RESERVE_PRODUCTS,
  reservePositionAdvice,
  classifyReserveProduct,
  resolveHolderHash,
  type ExclusionReason,
  type HolderEvidence,
  type PlacementEvaluation,
  type PositionGuarantee,
  type PositionLiquidity,
  type PositionTax,
  type RatePpm,
  type ReserveCoverage,
  type ReserveMarketRates,
  type ReserveProductId,
} from "@feudo/core";
import {
  INSTITUTIONS,
  institutionById,
  matchInstitutionByIssuer,
  matchInstitutionByLabel,
} from "@feudo/core/reference-data";

import { interpolate, interpolateAll } from "@/lib/interpolate";
import type { StatTileView } from "@/ui/stat-tile";
import type { ReservePositionRow } from "./repository";
import { t } from "./strings";
import { UNLISTED_INSTITUTION } from "./validation";

export const TOP_PLACEMENTS = 3;

export type MarkLiquidityChoice = "daily" | "not_daily" | "unknown";

export type ReserveMarkEdit = {
  isReserve: boolean;
  liquidity: MarkLiquidityChoice;
  institutionChoice: string;
  asksLiquidity: boolean;
  asksInstitution: boolean;
  automaticInstitutionName: string | null;
};

export type ReservePositionView = {
  accountId: string;
  name: string;
  institutionLabel: string;
  balanceLabel: string;
  liquidityLabel: string;
  liquidityUnknown: boolean;
  taxLabel: string;
  realYieldLabel: string;
  isReserve: boolean;
  advice: { label: string; tone: "suggest" | "warning" } | null;
  edit: ReserveMarkEdit;
};

export type PlacementRowView = {
  accountId: string;
  placeLabel: string;
  name: string;
  product: ReserveProductId;
  institutionName: string | null;
  institutionLabel: string;
  realYieldLabel: string;
  netYieldLabel: string;
  taxLabel: string;
  guaranteeLabel: string;
};

export type ExcludedPlacementView = {
  accountId: string;
  name: string;
  institutionLabel: string;
  reasonsLabel: string;
};

export type PlacementRankingView = {
  top: PlacementRowView[];
  alsoRanked: PlacementRowView[];
  excluded: ExcludedPlacementView[];
  indicatorsLabel: string;
};

export type ReserveCoverageView = {
  summaryLabel: string;
  percentLabel: string | null;
  monthsLabel: string | null;
  progressPercent: number;
};

export type InstitutionOption = { value: string; label: string };

export const INSTITUTION_OPTIONS: InstitutionOption[] = [
  ...INSTITUTIONS.map((institution) => ({ value: institution.id, label: institution.name })),
  { value: UNLISTED_INSTITUTION, label: t.markDialog.institutionUnlisted },
];

function money(centavos: number, currency: string = HOUSEHOLD_CURRENCY): string {
  return formatMoney({ amountCentavos: centavos, currency });
}

export function formatRate(ratePpm: RatePpm): string {
  return formatBasisPointsPercent(Math.round(ratePpm / 100));
}

function formatTenths(tenths: number): string {
  const sign = tenths < 0 ? "-" : "";
  const magnitude = Math.abs(tenths);
  const decimal = magnitude % 10;
  const whole = String(Math.trunc(magnitude / 10));
  return `${sign}${whole}${decimal === 0 ? "" : `,${String(decimal)}`}`;
}

function perYear(ratePpm: RatePpm): string {
  return interpolate(t.yield.perYear, "{rate}", formatRate(ratePpm));
}

function taxLabel(tax: PositionTax): string {
  switch (tax.kind) {
    case "bracket":
      return interpolate(t.tax.bracket, "{rate}", formatBasisPointsPercent(tax.basisPoints));
    case "acquisition_date_unknown":
      return interpolate(
        t.tax.acquisitionDateUnknown,
        "{rate}",
        formatBasisPointsPercent(tax.basisPoints),
      );
    case "exempt":
      return t.tax.exempt;
    case "none":
    case "unknown":
      return t.tax.none;
  }
}

function liquidityLabel(liquidity: PositionLiquidity): string {
  return t.liquidity[liquidity];
}

type AutomaticInstitution = { id: string | null; source: "issuer" | "label" };

// What Feudo concludes on its own: for a bank-issued instrument, the issuer the
// provider names, and never the connection's label when that issuer is not in
// the list; otherwise the label.
function automaticInstitution(row: ReservePositionRow): AutomaticInstitution {
  if (issuedProduct(row) && (row.issuerName !== null || row.issuerCnpj !== null)) {
    const issuer = { name: row.issuerName, cnpj: row.issuerCnpj };
    return { id: matchInstitutionByIssuer(issuer), source: "issuer" };
  }
  return { id: matchInstitutionByLabel(row.connectionLabel), source: "label" };
}

function issuedProduct(row: ReservePositionRow): boolean {
  const product = classifyReserveProduct({
    accountType: row.type,
    productType: row.productType,
    name: row.name,
  });
  return RESERVE_PRODUCTS[product].guarantee === "issued";
}

// An issuer the household picked wins; "unlisted" means none of the known
// institutions.
export function resolveInstitutionId(row: ReservePositionRow): string | null {
  if (row.institutionId === UNLISTED_INSTITUTION) {
    return null;
  }
  return row.institutionId ?? automaticInstitution(row).id;
}

function nameOf(id: string | null): string | null {
  return (id === null ? undefined : institutionById(id)?.name) ?? null;
}

function institutionName(row: ReservePositionRow): string | null {
  return nameOf(resolveInstitutionId(row));
}

// The provider names an issuer that is not in the reference list, and the
// household has not said otherwise.
function unlistedIssuer(row: ReservePositionRow): boolean {
  if (row.institutionId !== null) {
    return false;
  }
  const automatic = automaticInstitution(row);
  return automatic.source === "issuer" && automatic.id === null;
}

// The institution is only the connection's label, which for a bank-issued
// instrument may be the broker rather than the issuer.
function assumedIssuerName(row: ReservePositionRow): string | null {
  return row.institutionId === null &&
    issuedProduct(row) &&
    automaticInstitution(row).source === "label"
    ? institutionName(row)
    : null;
}

function institutionLabel(row: ReservePositionRow): string {
  const issuer = unlistedIssuer(row) ? row.issuerName : null;
  return institutionName(row) ?? issuer ?? row.connectionLabel;
}

function assuming(label: string, institution: string | null): string {
  return institution === null
    ? label
    : `${label}, ${interpolate(t.ranking.assumedIssuer, "{institution}", institution)}`;
}

function guaranteeLabel(guarantee: PositionGuarantee, assumed: string | null): string {
  switch (guarantee.kind) {
    case "fgc":
    case "fgcoop": {
      const template = guarantee.holderKnown
        ? t.ranking[guarantee.kind]
        : t.ranking.atLeast[guarantee.kind];
      const covered = assuming(
        interpolate(template, "{amount}", money(guarantee.headroomCentavos)),
        assumed,
      );
      if (guarantee.holderKnown) {
        return covered;
      }
      return `${covered}${assumed === null ? "," : ";"} ${t.ranking.holderUnknown}`;
    }
    case "sovereign":
      return t.ranking.sovereign;
    case "none":
      return "";
  }
}

function limitReachedLabel(guarantee: PositionGuarantee, assumed: string | null): string {
  const fund = guarantee.kind === "fgcoop" ? "fgcoop" : "fgc";
  const certain =
    (guarantee.kind === "fgc" || guarantee.kind === "fgcoop") && guarantee.limitCertainlyReached;
  const reason = certain ? t.ranking.limitReached[fund] : t.ranking.limitMayBeReached[fund];
  return assuming(reason, assumed);
}

function reasonLabel(
  reason: ExclusionReason,
  row: ReservePositionRow,
  guarantee: PositionGuarantee,
): string {
  if (reason === "fgc_limit_reached") {
    return limitReachedLabel(guarantee, assumedIssuerName(row));
  }
  if (reason === "institution_unknown" && unlistedIssuer(row)) {
    return t.ranking.reasons.issuer_unlisted;
  }
  return t.ranking.reasons[reason];
}

function reasonsLabel(
  row: ReservePositionRow,
  { exclusions, guarantee }: PlacementEvaluation,
): string {
  return exclusions.map((reason) => reasonLabel(reason, row, guarantee)).join("; ");
}

function markEdit(row: ReservePositionRow, evaluation: PlacementEvaluation): ReserveMarkEdit {
  const product = RESERVE_PRODUCTS[evaluation.product];
  return {
    isReserve: row.isReserve,
    liquidity: row.liquidity ?? "unknown",
    institutionChoice: row.institutionId ?? "auto",
    asksLiquidity: product.liquidity === "household",
    asksInstitution: product.guarantee === "deposit" || product.guarantee === "issued",
    automaticInstitutionName: nameOf(automaticInstitution(row).id),
  };
}

function indicatorRate(ratePpm: RatePpm | null): string {
  return ratePpm === null ? t.yield.unknown : formatRate(ratePpm);
}

export function indicatorsLabel(rates: ReserveMarketRates): string {
  if (
    rates.cdiAnnualPpm === null &&
    rates.selicAnnualPpm === null &&
    rates.ipca12MonthPpm === null
  ) {
    return t.ranking.indicatorsMissing;
  }
  return interpolateAll(t.ranking.indicators, {
    cdi: indicatorRate(rates.cdiAnnualPpm),
    selic: indicatorRate(rates.selicAnnualPpm),
    ipca: indicatorRate(rates.ipca12MonthPpm),
  });
}

function placementRow(
  row: ReservePositionRow,
  evaluation: PlacementEvaluation & { place: number },
): PlacementRowView {
  const placementYield = evaluation.yield;
  return {
    accountId: row.accountId,
    placeLabel: interpolate(t.ranking.place, "{place}", String(evaluation.place)),
    name: row.name,
    product: evaluation.product,
    institutionName: institutionName(row),
    institutionLabel: institutionLabel(row),
    realYieldLabel: placementYield ? perYear(placementYield.realAnnualPpm) : t.yield.unknown,
    netYieldLabel: placementYield
      ? interpolate(t.ranking.netYield, "{rate}", formatRate(placementYield.netAnnualPpm))
      : t.yield.unknown,
    taxLabel: taxLabel(evaluation.tax),
    guaranteeLabel: guaranteeLabel(evaluation.guarantee, assumedIssuerName(row)),
  };
}

export function buildPlacementViews(
  rows: readonly ReservePositionRow[],
  rates: ReserveMarketRates,
  today: string,
  holderEvidence: readonly HolderEvidence[],
): { positions: ReservePositionView[]; ranking: PlacementRankingView } {
  const rowsById = new Map(rows.map((row) => [row.accountId, row]));
  const { ranked, excluded } = rankReservePlacements(
    rows.map((row) => ({
      id: row.accountId,
      name: row.name,
      accountType: row.type,
      productType: row.productType,
      balanceCentavos: row.balanceCentavos,
      currency: row.currency,
      rateType: row.rateType,
      ratePpm: row.ratePpm,
      spreadPpm: row.spreadPpm,
      acquisitionDate: row.acquisitionDate,
      holderDocumentHash: resolveHolderHash(row, holderEvidence),
      institutionId: resolveInstitutionId(row),
      liquidityMark: row.liquidity,
    })),
    rates,
    today,
  );
  const evaluations = new Map<string, PlacementEvaluation>(
    [...ranked, ...excluded].map((evaluation) => [evaluation.position.id, evaluation]),
  );

  const positions = rows.flatMap((row): ReservePositionView[] => {
    const evaluation = evaluations.get(row.accountId);
    if (!evaluation) return [];
    const advice = reservePositionAdvice(evaluation, row.isReserve);
    return [
      {
        accountId: row.accountId,
        name: row.name,
        institutionLabel: institutionLabel(row),
        balanceLabel: money(row.balanceCentavos, row.currency),
        liquidityLabel: liquidityLabel(evaluation.liquidity),
        liquidityUnknown: evaluation.liquidity === "unknown",
        taxLabel: taxLabel(evaluation.tax),
        realYieldLabel: evaluation.yield
          ? perYear(evaluation.yield.realAnnualPpm)
          : t.yield.unknown,
        isReserve: row.isReserve,
        advice:
          advice === null
            ? null
            : {
                label: t.positions.advice[advice],
                tone: advice === "suggest" ? "suggest" : "warning",
              },
        edit: markEdit(row, evaluation),
      },
    ];
  });

  const rankedRows = ranked.flatMap((evaluation) => {
    const row = rowsById.get(evaluation.position.id);
    return row ? [placementRow(row, evaluation)] : [];
  });

  return {
    positions,
    ranking: {
      top: rankedRows.slice(0, TOP_PLACEMENTS),
      alsoRanked: rankedRows.slice(TOP_PLACEMENTS),
      excluded: excluded.flatMap((evaluation) => {
        const row = rowsById.get(evaluation.position.id);
        return row
          ? [
              {
                accountId: row.accountId,
                name: row.name,
                institutionLabel: institutionLabel(row),
                reasonsLabel: reasonsLabel(row, evaluation),
              },
            ]
          : [];
      }),
      indicatorsLabel: indicatorsLabel(rates),
    },
  };
}

// Marked accounts in a foreign currency are never added up, so `counted` can
// be zero while something is marked.
export type ReserveMarks = { counted: number; marked: number };

export function buildCurrentReserveTile(
  coverage: Pick<ReserveCoverage, "currentCentavos">,
  { counted, marked }: ReserveMarks,
): StatTileView {
  const label = t.tiles.currentReserve;
  if (counted === 0) {
    const foreign = marked === 1 ? t.tiles.foreignOnlyOne : t.tiles.foreignOnly;
    const meta = marked === 0 ? t.tiles.currentReserveMeta : foreign;
    return { label, value: "—", meta };
  }
  return {
    label,
    value: money(coverage.currentCentavos),
    meta:
      counted === 1
        ? t.tiles.currentReserveOne
        : interpolate(t.tiles.currentReserveCount, "{count}", String(counted)),
  };
}

export function buildCoverageTile(
  view: ReserveCoverageView,
  { counted, marked }: ReserveMarks,
): StatTileView {
  if (counted === 0) {
    const meta = marked === 0 ? t.tiles.coverageMeta : t.tiles.coverageForeignOnly;
    return { label: t.tiles.coverage, value: "—", meta };
  }
  // The share is null only when the target is zero.
  if (view.percentLabel === null) {
    return { label: t.tiles.coverage, value: "—", meta: t.tiles.coverageZeroTarget };
  }
  return { label: t.tiles.coverage, value: view.percentLabel, meta: view.monthsLabel };
}

export function buildCoverageView(
  coverage: ReserveCoverage,
  targetCentavos: number,
): ReserveCoverageView {
  const percentBasisPoints = coverage.percentBasisPoints;
  return {
    summaryLabel: interpolateAll(t.coverage.summary, {
      current: money(coverage.currentCentavos),
      target: money(targetCentavos),
    }),
    // Floored to the tenth shown, so 46.76% reads "46,7%", never "46,8%".
    percentLabel:
      percentBasisPoints === null
        ? null
        : formatBasisPointsPercent(Math.floor(percentBasisPoints / 10) * 10),
    monthsLabel:
      coverage.monthsTenths === null
        ? null
        : interpolate(t.coverage.months, "{months}", formatTenths(coverage.monthsTenths)),
    progressPercent:
      percentBasisPoints === null ? 0 : Math.min(100, Math.max(0, percentBasisPoints / 100)),
  };
}
