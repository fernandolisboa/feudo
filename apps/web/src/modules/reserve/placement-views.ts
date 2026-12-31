import {
  formatBasisPointsPercent,
  formatMoney,
  HOUSEHOLD_CURRENCY,
  rankReservePlacements,
  RESERVE_PRODUCTS,
  reservePositionAdvice,
  resolveHolderHash,
  resolvePositionIssuer,
  type ExclusionReason,
  type HolderEvidence,
  type InstitutionPick,
  type PlacementEvaluation,
  type PositionGuarantee,
  type PositionIssuer,
  type PositionLiquidity,
  type PositionTax,
  type RatePpm,
  type ReserveCoverage,
  type ReserveMarketRates,
  type ReserveProductId,
} from "@feudo/core";
import { INSTITUTIONS, institutionById } from "@feudo/core/reference-data";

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

function issuerOf(row: ReservePositionRow): PositionIssuer {
  return resolvePositionIssuer({
    pick: pickOf(row.institutionId),
    accountType: row.type,
    productType: row.productType,
    name: row.name,
    issuerName: row.issuerName,
    issuerCnpj: row.issuerCnpj,
    connectionLabel: row.connectionLabel,
  });
}

function pickOf(institutionId: string | null): InstitutionPick {
  if (institutionId === null) return { kind: "automatic" };
  if (institutionId === UNLISTED_INSTITUTION) return { kind: "unlisted" };
  return { kind: "institution", institutionId };
}

function nameOf(id: string | null): string | null {
  return (id === null ? undefined : institutionById(id)?.name) ?? null;
}

function hasUnlistedIssuer({ source, institutionId }: PositionIssuer): boolean {
  return source === "issuer" && institutionId === null;
}

function assumedIssuerName({ certainty, institutionId }: PositionIssuer): string | null {
  return certainty === "assumed" ? nameOf(institutionId) : null;
}

function assumedLabel(institution: string): string {
  return interpolate(t.ranking.assumedIssuerLabel, "{institution}", institution);
}

// The connection's label may name a broker, so it is never shown as the bank
// once the household or the provider points somewhere outside the list.
function institutionLabel(row: ReservePositionRow, issuer: PositionIssuer): string {
  const name = nameOf(issuer.institutionId);
  if (name !== null) return name;
  const connection = interpolate(t.ranking.connectionLabel, "{connection}", row.connectionLabel);
  switch (issuer.source) {
    case "household":
      return row.issuerName ?? connection;
    case "issuer":
      return row.issuerName ?? t.ranking.otherInstitution;
    case "label":
      return issuer.certainty === "unidentified" ? connection : row.connectionLabel;
  }
}

function caveatedInstitutionLabel(row: ReservePositionRow, issuer: PositionIssuer): string {
  const assumed = assumedIssuerName(issuer);
  return assumed === null ? institutionLabel(row, issuer) : assumedLabel(assumed);
}

function excludedInstitutionLabel(
  row: ReservePositionRow,
  issuer: PositionIssuer,
  { exclusions }: PlacementEvaluation,
): string {
  // The limit reason already says which issuer was assumed.
  return exclusions.includes("fgc_limit_reached")
    ? institutionLabel(row, issuer)
    : caveatedInstitutionLabel(row, issuer);
}

function assuming(label: string, institution: string | null): string {
  return institution === null
    ? label
    : `${label}, ${interpolate(t.ranking.assumedIssuer, "{institution}", institution)}`;
}

type FundGuarantee = Extract<PositionGuarantee, { kind: "fgc" | "fgcoop" }>;

function minimumReasonsLabel({ kind, minimumReasons }: FundGuarantee): string {
  return new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(
    minimumReasons.map((reason) => t.ranking.minimumReasons[kind][reason]),
  );
}

function guaranteeLabel(guarantee: PositionGuarantee, assumed: string | null): string {
  switch (guarantee.kind) {
    case "fgc":
    case "fgcoop": {
      const template = guarantee.headroomIsMinimum
        ? t.ranking.atLeast[guarantee.kind]
        : t.ranking[guarantee.kind];
      const covered = interpolate(template, "{amount}", money(guarantee.headroomCentavos));
      return assuming(
        guarantee.headroomIsMinimum ? `${covered} (${minimumReasonsLabel(guarantee)})` : covered,
        assumed,
      );
    }
    case "sovereign":
      return t.ranking.sovereign;
    case "none":
      return "";
  }
}

function limitReason(guarantee: PositionGuarantee): string {
  switch (guarantee.kind) {
    case "fgc":
    case "fgcoop":
      if (guarantee.limitCertainlyReached) return t.ranking.limitReached[guarantee.kind];
      return interpolate(
        t.ranking.limitMayBeReached[guarantee.kind],
        "{reasons}",
        minimumReasonsLabel(guarantee),
      );
    case "sovereign":
    case "none":
      return "";
  }
}

function reasonLabel(
  reason: ExclusionReason,
  issuer: PositionIssuer,
  { guarantee, product }: PlacementEvaluation,
): string {
  if (reason === "fgc_limit_reached") {
    return assuming(limitReason(guarantee), assumedIssuerName(issuer));
  }
  if (reason === "institution_unknown") {
    if (hasUnlistedIssuer(issuer)) return t.ranking.reasons.issuer_unlisted;
    if (issuer.source === "household") {
      return RESERVE_PRODUCTS[product].guarantee === "deposit"
        ? t.ranking.reasons.institution_outside_list
        : t.ranking.reasons.issuer_outside_list;
    }
  }
  return t.ranking.reasons[reason];
}

function reasonsLabel(issuer: PositionIssuer, evaluation: PlacementEvaluation): string {
  return evaluation.exclusions.map((reason) => reasonLabel(reason, issuer, evaluation)).join("; ");
}

function automaticInstitutionName({
  automaticInstitutionId,
  automaticCertainty,
}: PositionIssuer): string | null {
  const name = nameOf(automaticInstitutionId);
  return name !== null && automaticCertainty === "assumed" ? assumedLabel(name) : name;
}

function markEdit(
  row: ReservePositionRow,
  issuer: PositionIssuer,
  evaluation: PlacementEvaluation,
): ReserveMarkEdit {
  const product = RESERVE_PRODUCTS[evaluation.product];
  return {
    isReserve: row.isReserve,
    liquidity: row.liquidity ?? "unknown",
    institutionChoice: row.institutionId ?? "auto",
    asksLiquidity: product.liquidity === "household",
    asksInstitution: product.guarantee === "deposit" || product.guarantee === "issued",
    automaticInstitutionName: automaticInstitutionName(issuer),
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
  issuer: PositionIssuer,
  evaluation: PlacementEvaluation & { place: number },
): PlacementRowView {
  const placementYield = evaluation.yield;
  return {
    accountId: row.accountId,
    placeLabel: interpolate(t.ranking.place, "{place}", String(evaluation.place)),
    name: row.name,
    product: evaluation.product,
    institutionName: nameOf(issuer.institutionId),
    institutionLabel: institutionLabel(row, issuer),
    realYieldLabel: placementYield ? perYear(placementYield.realAnnualPpm) : t.yield.unknown,
    netYieldLabel: placementYield
      ? interpolate(t.ranking.netYield, "{rate}", formatRate(placementYield.netAnnualPpm))
      : t.yield.unknown,
    taxLabel: taxLabel(evaluation.tax),
    guaranteeLabel: guaranteeLabel(evaluation.guarantee, assumedIssuerName(issuer)),
  };
}

export function buildPlacementViews(
  rows: readonly ReservePositionRow[],
  rates: ReserveMarketRates,
  today: string,
  holderEvidence: readonly HolderEvidence[],
): { positions: ReservePositionView[]; ranking: PlacementRankingView } {
  const resolved = rows.map((row) => ({ row, issuer: issuerOf(row) }));
  const byId = new Map(resolved.map((entry) => [entry.row.accountId, entry]));
  const { ranked, excluded } = rankReservePlacements(
    resolved.map(({ row, issuer }) => ({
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
      institutionId: issuer.institutionId,
      issuerCertainty: issuer.certainty,
      liquidityMark: row.liquidity,
    })),
    rates,
    today,
  );
  const evaluations = new Map<string, PlacementEvaluation>(
    [...ranked, ...excluded].map((evaluation) => [evaluation.position.id, evaluation]),
  );

  const positions = resolved.flatMap(({ row, issuer }): ReservePositionView[] => {
    const evaluation = evaluations.get(row.accountId);
    if (!evaluation) return [];
    const advice = reservePositionAdvice(evaluation, row.isReserve);
    return [
      {
        accountId: row.accountId,
        name: row.name,
        institutionLabel: caveatedInstitutionLabel(row, issuer),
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
        edit: markEdit(row, issuer, evaluation),
      },
    ];
  });

  const rankedRows = ranked.flatMap((evaluation) => {
    const entry = byId.get(evaluation.position.id);
    return entry ? [placementRow(entry.row, entry.issuer, evaluation)] : [];
  });

  return {
    positions,
    ranking: {
      top: rankedRows.slice(0, TOP_PLACEMENTS),
      alsoRanked: rankedRows.slice(TOP_PLACEMENTS),
      excluded: excluded.flatMap((evaluation) => {
        const entry = byId.get(evaluation.position.id);
        return entry
          ? [
              {
                accountId: entry.row.accountId,
                name: entry.row.name,
                institutionLabel: excludedInstitutionLabel(entry.row, entry.issuer, evaluation),
                reasonsLabel: reasonsLabel(entry.issuer, evaluation),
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
