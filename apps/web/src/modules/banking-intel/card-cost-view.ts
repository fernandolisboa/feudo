import {
  bankCostForHousehold,
  formatMoney,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  type AverageCardSpend,
  type AverageIncome,
  type BankComparison,
  type HouseholdBankCost,
  type WaiverStatus,
  type YearMonth,
} from "@feudo/core";
import type { BankPricing } from "@feudo/core/reference-data";

import type { HouseholdScope } from "@/modules/households";
import { getHouseholdAverages, type AveragesClock } from "@/modules/ledger";

import { interpolate, interpolateAll } from "@/lib/interpolate";
import type { Database } from "@/platform/db/client";
import type { StatTileView } from "@/ui/stat-tile";

import { bankHref, institutionName, isInUse } from "./bank-identity";
import { referenceProfileOf } from "./bank-profiles";
import { getHouseholdBalances, type HouseholdBalances, type HouseholdSavings } from "./service";
import { t } from "./strings";

export type HouseholdFigures = HouseholdBalances & {
  income: AverageIncome | null;
  cardSpend: AverageCardSpend | null;
  hasCompleteMonth: boolean;
};

export type WaiverView = { text: string; applies: boolean; note: string | null };

export type CardCostRow = {
  institutionId: string;
  href: string;
  name: string;
  inUse: boolean;
  cardName: string;
  cardNote: string | null;
  waivers: WaiverView[];
  packageLabel: string;
  costLabel: string;
  fullFeeLabel: string | null;
};

export type CardCostView = {
  spendTile: StatTileView;
  savingsTile: StatTileView;
  rows: CardCostRow[];
};

export async function loadHouseholdFigures(
  db: Database,
  scope: HouseholdScope,
  clock: AveragesClock,
): Promise<HouseholdFigures> {
  const [averages, balances] = await Promise.all([
    getHouseholdAverages(db, scope, clock),
    getHouseholdBalances(scope, db),
  ]);
  return { ...averages, ...balances };
}

export function money(amountCentavos: number): string {
  return formatMoney({ amountCentavos, currency: HOUSEHOLD_CURRENCY });
}

function wholeReais(amountCentavos: number): string {
  return money(amountCentavos).replace(/,00$/, "");
}

// Rounded towards what never flatters the household: a shortfall up, a total down.
function shortfallReais(amountCentavos: number): string {
  return wholeReais(Math.ceil(amountCentavos / 100) * 100);
}

function totalReais(amountCentavos: number): string {
  return wholeReais(Math.floor(amountCentavos / 100) * 100);
}

function waiverText(waiver: WaiverStatus): string {
  const conditions = [
    waiver.minMonthlySpendCentavos === null
      ? null
      : interpolate(
          t.cardCost.waiver.spend,
          "{amount}",
          wholeReais(waiver.minMonthlySpendCentavos),
        ),
    waiver.minInvestedCentavos === null
      ? null
      : interpolate(t.cardCost.waiver.invested, "{amount}", wholeReais(waiver.minInvestedCentavos)),
  ].filter((condition) => condition !== null);
  const template =
    waiver.discountPercent === 100
      ? t.cardCost.waiver.free
      : waiver.discountPercent === 50
        ? t.cardCost.waiver.half
        : t.cardCost.waiver.discount;
  return interpolateAll(template, {
    percent: String(waiver.discountPercent),
    conditions: conditions.join(` ${t.cardCost.waiver.and} `),
  });
}

function waiverNote(waiver: WaiverStatus, figures: HouseholdFigures): string | null {
  if (waiver.met) return null;
  const parts: string[] = [];
  if (figures.cardSpend !== null && waiver.spendShortfallCentavos > 0) {
    parts.push(
      interpolate(
        t.cardCost.waiver.spendShortfall,
        "{amount}",
        shortfallReais(waiver.spendShortfallCentavos),
      ),
    );
  }
  if (waiver.investedShortfallCentavos > 0) {
    parts.push(
      interpolate(
        waiver.investedTotalCovers
          ? t.cardCost.waiver.investedCovered
          : t.cardCost.waiver.investedTotal,
        "{amount}",
        totalReais(figures.savings.totalCentavos),
      ),
    );
  }
  return parts.length === 0 ? null : parts.join(" · ");
}

function costFor(
  institutionId: string,
  pricing: BankPricing,
  figures: HouseholdFigures,
): HouseholdBankCost {
  return bankCostForHousehold({
    card: pricing.card,
    averageCardSpendCentavos: figures.cardSpend?.averageCentavos ?? 0,
    investedAtBankCentavos: figures.savings.byInstitution.get(institutionId) ?? 0,
    investedTotalCentavos: figures.savings.totalCentavos,
  });
}

export function waiverViews(
  institutionId: string,
  pricing: BankPricing,
  figures: HouseholdFigures,
): WaiverView[] {
  const cost = costFor(institutionId, pricing, figures);
  return cost.waivers.map((waiver) => ({
    text: waiverText(waiver),
    applies: waiver.applies,
    note: waiverNote(waiver, figures),
  }));
}

// Without an average spend there is no cost to state.
export function annualCostCentavos(
  institutionId: string,
  pricing: BankPricing,
  figures: HouseholdFigures,
): number | null {
  return figures.cardSpend === null
    ? null
    : costFor(institutionId, pricing, figures).annualCostCentavos;
}

export function cardCostLine(institutionId: string, figures: HouseholdFigures): string | null {
  const pricing = referenceProfileOf(institutionId)?.pricing;
  if (pricing === undefined) return null;
  const cost = annualCostCentavos(institutionId, pricing, figures);
  return cost === null ? null : interpolate(t.cardCost.candidateLine, "{amount}", money(cost));
}

export function annualFeeLabel(pricing: BankPricing): string {
  return costPerYearLabel(pricing.card.annualFeeCentavos);
}

export function costPerYearLabel(amountCentavos: number): string {
  return interpolate(t.cardCost.perYear, "{amount}", money(amountCentavos));
}

export function packageLabel(pricing: BankPricing): string {
  return pricing.basicPackage === null
    ? t.cardCost.packageVaries
    : interpolate(t.cardCost.perMonth, "{amount}", money(pricing.basicPackage.monthlyFeeCentavos));
}

export function monthSpanLabel(months: readonly YearMonth[]): string {
  const [first] = months;
  const last = months[months.length - 1];
  if (first === undefined || last === undefined) return t.cardCost.spend.noMonth;
  const lastLabel = formatYearMonth(last);
  if (first === last) return interpolate(t.cardCost.spend.oneMonth, "{month}", lastLabel);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  const firstLabel = formatYearMonth(first);
  return interpolateAll(t.cardCost.spend.months, {
    first: sameYear ? firstLabel.replace(/ de \d{4}$/, "") : firstLabel,
    last: lastLabel,
  });
}

export function markPreviousGroup(
  text: string,
  average: { previousGroup: boolean } | null,
): string {
  return average?.previousGroup ? interpolate(t.cardCost.previousGroup, "{meta}", text) : text;
}

export function averageSpanLabel(average: AverageIncome): string {
  return markPreviousGroup(monthSpanLabel(average.monthsUsed), average);
}

export function spendTile(spend: AverageCardSpend | null, hasCompleteMonth: boolean): StatTileView {
  const none = hasCompleteMonth ? t.cardCost.spend.noSpend : t.cardCost.spend.noMonth;
  return {
    label: t.cardCost.spend.label,
    value: spend === null ? t.cardCost.unknown : money(spend.averageCentavos),
    meta: spend === null ? none : averageSpanLabel(spend),
  };
}

export function savingsTile(savings: HouseholdSavings): StatTileView {
  const { accountCount } = savings;
  return {
    label: t.cardCost.savings.label,
    value: money(savings.totalCentavos),
    meta:
      accountCount === 0
        ? t.cardCost.savings.noAccounts
        : accountCount === 1
          ? t.cardCost.savings.oneAccount
          : interpolate(t.cardCost.savings.accounts, "{count}", String(accountCount)),
  };
}

type Entry = { row: CardCostRow; priced: boolean; cost: number | null };

function entryFor(institutionId: string, inUse: boolean, figures: HouseholdFigures): Entry {
  const base = {
    institutionId,
    href: bankHref(institutionId),
    name: institutionName(institutionId),
    inUse,
  };
  const pricing = referenceProfileOf(institutionId)?.pricing;
  if (pricing === undefined) {
    return {
      priced: false,
      cost: null,
      row: {
        ...base,
        cardName: t.cardCost.notSurveyed,
        cardNote: null,
        waivers: [],
        packageLabel: t.cardCost.unknown,
        costLabel: t.cardCost.unknown,
        fullFeeLabel: null,
      },
    };
  }
  const cost = annualCostCentavos(institutionId, pricing, figures);
  return {
    priced: true,
    cost,
    row: {
      ...base,
      cardName: pricing.card.name,
      cardNote: pricing.card.notePtBr ?? null,
      waivers: waiverViews(institutionId, pricing, figures),
      packageLabel: packageLabel(pricing),
      costLabel: cost === null ? t.cardCost.unknown : money(cost),
      fullFeeLabel:
        cost === null || cost === pricing.card.annualFeeCentavos
          ? null
          : interpolate(t.cardCost.fullFee, "{amount}", money(pricing.card.annualFeeCentavos)),
    },
  };
}

export function buildCardCostView(
  comparison: BankComparison,
  figures: HouseholdFigures,
): CardCostView {
  const entries = comparison.reviewed
    .filter((score) => score.unmetRequirements.length === 0)
    .map((score) =>
      entryFor(score.institutionId, isInUse(comparison, score.institutionId), figures),
    )
    .sort((a, b) => Number(b.priced) - Number(a.priced) || (a.cost ?? 0) - (b.cost ?? 0));
  return {
    spendTile: spendTile(figures.cardSpend, figures.hasCompleteMonth),
    savingsTile: savingsTile(figures.savings),
    rows: entries.map((entry) => entry.row),
  };
}
