import { FGC_LIMIT_PER_CONGLOMERATE, FGCOOP_LIMIT_PER_INSTITUTION } from "../institutions/fgc";
import type { Institution } from "../institutions/institution";
import { institutionById } from "../institutions/institutions";
import type { RatePpm } from "../market-data/rates";
import { HOUSEHOLD_CURRENCY } from "../money/money";
import type { IssuerCertainty } from "./issuer";
import {
  classifyReserveProduct,
  RESERVE_PRODUCTS,
  type LiquidityMark,
  type RateType,
  type ReserveAccountType,
  type ReserveProduct,
  type ReserveProductId,
} from "./products";
import { positionTax, taxBasisPoints, type PositionTax } from "./tax";
import {
  grossAnnualYield,
  netAnnualYield,
  realAnnualYield,
  type ReserveMarketRates,
} from "./yield";

export type ReservePositionInput = {
  id: string;
  name: string;
  accountType: ReserveAccountType;
  productType: string | null;
  balanceCentavos: number;
  currency: string;
  rateType: RateType | null;
  ratePpm: RatePpm | null;
  spreadPpm: RatePpm | null;
  acquisitionDate: string | null;
  holderDocumentHash: string | null;
  institutionId: string | null;
  issuerCertainty: IssuerCertainty;
  liquidityMark: LiquidityMark | null;
};

export type PositionLiquidity = LiquidityMark | "unknown";

export const HEADROOM_REASONS = [
  "own_holder_unknown",
  "other_holder_unknown",
  "other_issuer_assumed",
  "issuer_unidentified",
] as const;
export type HeadroomReason = (typeof HEADROOM_REASONS)[number];

export type PositionGuarantee =
  | {
      kind: "fgc" | "fgcoop";
      institutionId: string;
      headroomCentavos: number;
      headroomIsMinimum: boolean;
      minimumReasons: HeadroomReason[];
      limitCertainlyReached: boolean;
    }
  | { kind: "sovereign" }
  | { kind: "none" };

export const EXCLUSION_REASONS = [
  "foreign_currency",
  "not_liquid",
  "liquidity_unknown",
  "product_unknown",
  "not_covered",
  "payment_institution_balance",
  "institution_unknown",
  "fgc_limit_reached",
  "rate_unknown",
  "market_data_unavailable",
] as const;
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];

export type PlacementYield = {
  grossAnnualPpm: RatePpm;
  netAnnualPpm: RatePpm;
  realAnnualPpm: RatePpm;
};

export type PlacementEvaluation = {
  position: ReservePositionInput;
  product: ReserveProductId;
  liquidity: PositionLiquidity;
  guarantee: PositionGuarantee;
  tax: PositionTax;
  yield: PlacementYield | null;
  exclusions: ExclusionReason[];
};

export type RankedPlacement = PlacementEvaluation & { place: number };

export type ReservePlacementRanking = {
  ranked: RankedPlacement[];
  excluded: PlacementEvaluation[];
};

type GuaranteeBucket = { kind: "fgc" | "fgcoop"; key: string; limitCentavos: number };

type GuaranteeResolution =
  | { status: "fund"; institution: Institution; bucket: GuaranteeBucket }
  | { status: "sovereign" }
  | { status: "excluded"; reason: ExclusionReason };

function liquidityOf(product: ReserveProduct, mark: LiquidityMark | null): PositionLiquidity {
  return product.liquidity === "daily" ? "daily" : (mark ?? "unknown");
}

function fundBucket(institution: Institution): GuaranteeBucket {
  const guarantee = institution.depositGuarantee;
  switch (guarantee.fund) {
    case "FGC":
      return {
        kind: "fgc",
        key: `fgc:${guarantee.conglomerate.code}`,
        limitCentavos: FGC_LIMIT_PER_CONGLOMERATE.amountCentavos,
      };
    case "FGCoop":
      // The limit is per associated cooperative, which the provider does not
      // name: every position at the cooperative system shares one limit,
      // which can only understate the headroom, never overstate it.
      return {
        kind: "fgcoop",
        key: `fgcoop:${institution.id}`,
        limitCentavos: FGCOOP_LIMIT_PER_INSTITUTION.amountCentavos,
      };
  }
}

function resolveGuarantee(
  product: ReserveProduct,
  institutionId: string | null,
): GuaranteeResolution {
  switch (product.guarantee) {
    case "sovereign":
      return { status: "sovereign" };
    case "none":
      return { status: "excluded", reason: "not_covered" };
    case "unknown":
      return { status: "excluded", reason: "product_unknown" };
    case "deposit":
    case "issued": {
      const institution = institutionId === null ? undefined : institutionById(institutionId);
      if (!institution) {
        return { status: "excluded", reason: "institution_unknown" };
      }
      // A payment institution is not an FGC member: the balance it holds is
      // not a deposit, while what its conglomerate's bank issues is covered.
      if (
        product.guarantee === "deposit" &&
        institution.accountHolder.kind === "payment-institution"
      ) {
        return { status: "excluded", reason: "payment_institution_balance" };
      }
      return { status: "fund", institution, bucket: fundBucket(institution) };
    }
  }
}

type ResolvedPosition = {
  position: ReservePositionInput;
  productId: ReserveProductId;
  resolution: GuaranteeResolution;
};

type CountedPosition = {
  id: string;
  holder: string | null;
  issuerCertainty: IssuerCertainty;
  balanceCentavos: number;
};

type FundUse = {
  byBucket: Map<string, CountedPosition[]>;
  unidentified: CountedPosition[];
};

// Only what takes up a limit: a positive balance in the household's currency,
// either placed in a bucket or issued by a bank nothing identifies.
function fundUse(resolved: readonly ResolvedPosition[]): FundUse {
  const use: FundUse = { byBucket: new Map(), unidentified: [] };
  for (const { position, productId, resolution } of resolved) {
    if (position.currency !== HOUSEHOLD_CURRENCY || position.balanceCentavos <= 0) {
      continue;
    }
    const counted = {
      id: position.id,
      holder: position.holderDocumentHash,
      issuerCertainty: position.issuerCertainty,
      balanceCentavos: position.balanceCentavos,
    };
    if (resolution.status === "fund") {
      const inBucket = use.byBucket.get(resolution.bucket.key) ?? [];
      inBucket.push(counted);
      use.byBucket.set(resolution.bucket.key, inBucket);
    } else if (
      RESERVE_PRODUCTS[productId].guarantee === "issued" &&
      position.issuerCertainty === "unidentified"
    ) {
      use.unidentified.push(counted);
    }
  }
  return use;
}

function sumOf(positions: readonly CountedPosition[]): number {
  return positions.reduce((total, position) => total + position.balanceCentavos, 0);
}

type Headroom = {
  headroomCentavos: number;
  headroomIsMinimum: boolean;
  minimumReasons: HeadroomReason[];
  limitCertainlyReached: boolean;
};

// One CPF's credits against one conglomerate (or cooperative) share one limit
// (ADR-0009). A position whose holder is unknown may be anyone's, and one whose
// issuer is unidentified may be any bank's, so both count here: the headroom
// can be understated, never overstated.
function headroomOf(
  rowId: string,
  holder: string | null,
  bucket: GuaranteeBucket,
  counted: readonly CountedPosition[],
): Headroom {
  const totals = new Map<string, number>();
  for (const position of counted) {
    if (position.holder !== null) {
      totals.set(position.holder, (totals.get(position.holder) ?? 0) + position.balanceCentavos);
    }
  }
  const largestCentavos = Math.max(0, ...totals.values());
  const ownCentavos = holder === null ? largestCentavos : (totals.get(holder) ?? 0);
  const unknownCentavos = sumOf(counted.filter((position) => position.holder === null));

  const subtracted = counted.filter(
    (position) =>
      position.holder === null ||
      (holder === null
        ? totals.get(position.holder) === largestCentavos
        : position.holder === holder),
  );
  const others = subtracted.filter((position) => position.id !== rowId);
  const applies: Record<HeadroomReason, boolean> = {
    own_holder_unknown: holder === null,
    // An unidentified one is not known to be at this bank, which is what the
    // holder reason says of a position.
    other_holder_unknown: others.some(
      (position) => position.holder === null && position.issuerCertainty !== "unidentified",
    ),
    other_issuer_assumed: others.some((position) => position.issuerCertainty === "assumed"),
    issuer_unidentified: others.some((position) => position.issuerCertainty === "unidentified"),
  };
  const minimumReasons = HEADROOM_REASONS.filter((reason) => applies[reason]);
  const certainCentavos = sumOf(
    subtracted.filter(
      (position) =>
        position.holder === holder &&
        (position.id === rowId || position.issuerCertainty === "known"),
    ),
  );

  return {
    headroomCentavos: Math.max(0, bucket.limitCentavos - ownCentavos - unknownCentavos),
    headroomIsMinimum: minimumReasons.length > 0,
    minimumReasons,
    limitCertainlyReached: holder !== null && certainCentavos >= bucket.limitCentavos,
  };
}

function evaluate(
  { position, productId, resolution }: ResolvedPosition,
  use: FundUse,
  rates: ReserveMarketRates,
  today: string,
): PlacementEvaluation {
  const product: ReserveProduct = RESERVE_PRODUCTS[productId];
  const liquidity = liquidityOf(product, position.liquidityMark);
  const tax = positionTax(product.tax, position.acquisitionDate, today);
  const exclusions: ExclusionReason[] = [];

  if (position.currency !== HOUSEHOLD_CURRENCY) {
    exclusions.push("foreign_currency");
  }
  if (liquidity === "not_daily") {
    exclusions.push("not_liquid");
  } else if (liquidity === "unknown") {
    exclusions.push("liquidity_unknown");
  }

  let guarantee: PositionGuarantee = { kind: "none" };
  switch (resolution.status) {
    case "excluded":
      exclusions.push(resolution.reason);
      break;
    case "sovereign":
      guarantee = { kind: "sovereign" };
      break;
    case "fund": {
      const headroom = headroomOf(position.id, position.holderDocumentHash, resolution.bucket, [
        ...(use.byBucket.get(resolution.bucket.key) ?? []),
        ...use.unidentified,
      ]);
      guarantee = {
        kind: resolution.bucket.kind,
        institutionId: resolution.institution.id,
        ...headroom,
      };
      if (headroom.headroomCentavos <= 0 && position.currency === HOUSEHOLD_CURRENCY) {
        exclusions.push("fgc_limit_reached");
      }
      break;
    }
  }

  const gross = grossAnnualYield(product.yield, position, rates);
  const taxBp = taxBasisPoints(tax);
  let placementYield: PlacementYield | null = null;
  if (gross.status !== "ok") {
    exclusions.push(gross.status);
  } else if (rates.ipca12MonthPpm === null) {
    exclusions.push("market_data_unavailable");
  } else if (taxBp !== null && position.currency === HOUSEHOLD_CURRENCY) {
    const netAnnualPpm = netAnnualYield(gross.annualPpm, taxBp);
    placementYield = {
      grossAnnualPpm: gross.annualPpm,
      netAnnualPpm,
      realAnnualPpm: realAnnualYield(netAnnualPpm, rates.ipca12MonthPpm),
    };
  }

  return {
    position,
    product: productId,
    liquidity,
    guarantee,
    tax,
    yield: placementYield,
    exclusions: [...new Set(exclusions)],
  };
}

function tieBreakHeadroom(guarantee: PositionGuarantee): number {
  switch (guarantee.kind) {
    case "sovereign":
      return Number.POSITIVE_INFINITY;
    case "fgc":
    case "fgcoop":
      return guarantee.headroomCentavos;
    case "none":
      return Number.NEGATIVE_INFINITY;
  }
}

function compareRanked(a: PlacementEvaluation, b: PlacementEvaluation): number {
  const yieldDelta = (b.yield?.realAnnualPpm ?? 0) - (a.yield?.realAnnualPpm ?? 0);
  if (yieldDelta !== 0) {
    return yieldDelta;
  }
  const headroomA = tieBreakHeadroom(a.guarantee);
  const headroomB = tieBreakHeadroom(b.guarantee);
  if (headroomA !== headroomB) {
    return headroomB > headroomA ? 1 : -1;
  }
  return (
    a.position.name.localeCompare(b.position.name, "pt-BR") ||
    (a.position.id < b.position.id ? -1 : a.position.id > b.position.id ? 1 : 0)
  );
}

// ADR-0009: a hard filter (redeemable within one business day, and covered by
// the FGC or FGCoop with headroom left for the holder, or Tesouro Selic),
// then net real yield, ties broken by FGC headroom. Every position comes out
// exactly once, ranked with its place or excluded with every reason that
// applies, in input order.
export function rankReservePlacements(
  positions: readonly ReservePositionInput[],
  rates: ReserveMarketRates,
  today: string,
): ReservePlacementRanking {
  const resolved = positions.map((position) => {
    const productId = classifyReserveProduct(position);
    return {
      position,
      productId,
      resolution: resolveGuarantee(RESERVE_PRODUCTS[productId], position.institutionId),
    };
  });
  const use = fundUse(resolved);
  const evaluations = resolved.map((entry) => evaluate(entry, use, rates, today));

  const ranked = evaluations
    .filter((evaluation) => evaluation.exclusions.length === 0)
    .sort(compareRanked)
    .map((evaluation, index) => ({ ...evaluation, place: index + 1 }));
  const excluded = evaluations.filter((evaluation) => evaluation.exclusions.length > 0);

  return { ranked, excluded };
}

export type ReservePositionAdvice =
  "suggest" | "foreign_currency" | "not_liquid" | "liquidity_unknown" | null;

// What the positions table says next to each position: a liquid, covered
// position outside the reserve is suggested; a reserve position that is not
// added up (foreign currency), is not liquid, or whose liquidity nobody
// confirmed yet, is warned about.
export function reservePositionAdvice(
  evaluation: PlacementEvaluation,
  isReserve: boolean,
): ReservePositionAdvice {
  if (isReserve) {
    if (evaluation.position.currency !== HOUSEHOLD_CURRENCY) return "foreign_currency";
    if (evaluation.liquidity === "not_daily") return "not_liquid";
    if (evaluation.liquidity === "unknown") return "liquidity_unknown";
    return null;
  }
  return evaluation.exclusions.length === 0 ? "suggest" : null;
}
