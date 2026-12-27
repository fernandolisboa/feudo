import {
  bankCostForHousehold,
  formatMoney,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  type AverageCardSpend,
  type BankComparison,
  type HouseholdBankCost,
  type WaiverStatus,
  type YearMonth,
} from "@feudo/core";
import { institutionById, type BankPricing } from "@feudo/core/reference-data";

import type { HouseholdScope } from "@/modules/households";
import { getHouseholdCardSpend, type DashboardReadSettings } from "@/modules/ledger";

import { interpolate, interpolateAll } from "@/lib/interpolate";
import type { Database } from "@/platform/db/client";
import type { StatTileView } from "@/ui/stat-tile";

import { referenceProfileOf } from "./bank-profiles";
import { getHouseholdSavings, type HouseholdSavings } from "./service";
import { t } from "./strings";

export type HouseholdCardFigures = { spend: AverageCardSpend | null; savings: HouseholdSavings };

export type WaiverView = { text: string; applies: boolean; note: string | null };

export type CardCostRow = {
  institutionId: string;
  href: string;
  name: string;
  inUse: boolean;
  cardName: string;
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

export async function loadHouseholdCardFigures(
  db: Database,
  scope: HouseholdScope,
  clock: DashboardReadSettings & { now: Date },
): Promise<HouseholdCardFigures> {
  const [spend, savings] = await Promise.all([
    getHouseholdCardSpend(db, scope, clock),
    getHouseholdSavings(scope, db),
  ]);
  return { spend, savings };
}

function money(amountCentavos: number): string {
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

function waiverNote(waiver: WaiverStatus, figures: HouseholdCardFigures): string | null {
  if (waiver.met) return null;
  const parts: string[] = [];
  if (figures.spend !== null && waiver.spendShortfallCentavos > 0) {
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
  figures: HouseholdCardFigures,
): HouseholdBankCost {
  return bankCostForHousehold({
    card: pricing.card,
    averageCardSpendCentavos: figures.spend?.averageCentavos ?? 0,
    investedAtBankCentavos: figures.savings.byInstitution.get(institutionId) ?? 0,
    investedTotalCentavos: figures.savings.totalCentavos,
  });
}

export function waiverViews(
  institutionId: string,
  pricing: BankPricing,
  figures: HouseholdCardFigures,
): WaiverView[] {
  const cost = costFor(institutionId, pricing, figures);
  const applied = cost.waivers.findIndex(
    (waiver) => waiver.met && waiver.discountPercent === cost.discountPercent,
  );
  return cost.waivers.map((waiver, index) => ({
    text: waiverText(waiver),
    applies: index === applied,
    note: waiverNote(waiver, figures),
  }));
}

// Without an average spend there is no cost to state.
export function annualCostCentavos(
  institutionId: string,
  pricing: BankPricing,
  figures: HouseholdCardFigures,
): number | null {
  return figures.spend === null
    ? null
    : costFor(institutionId, pricing, figures).annualCostCentavos;
}

export function cardCostLine(institutionId: string, figures: HouseholdCardFigures): string | null {
  const pricing = referenceProfileOf(institutionId)?.pricing;
  if (pricing === undefined) return null;
  const cost = annualCostCentavos(institutionId, pricing, figures);
  return cost === null ? null : interpolate(t.cardCost.candidateLine, "{amount}", money(cost));
}

export function annualFeeLabel(pricing: BankPricing): string {
  return interpolate(t.cardCost.perYear, "{amount}", money(pricing.card.annualFeeCentavos));
}

export function costPerYearLabel(amountCentavos: number): string {
  return interpolate(t.cardCost.perYear, "{amount}", money(amountCentavos));
}

export function packageLabel(pricing: BankPricing): string {
  return pricing.basicPackage === null
    ? t.cardCost.packageVaries
    : interpolate(t.cardCost.perMonth, "{amount}", money(pricing.basicPackage.monthlyFeeCentavos));
}

// "agosto a novembro de 2026", naming the year once when both ends share it.
function monthSpanLabel(months: readonly YearMonth[]): string {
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

function spendTile(spend: AverageCardSpend | null): StatTileView {
  return {
    label: t.cardCost.spend.label,
    value: spend === null ? t.cardCost.unknown : money(spend.averageCentavos),
    meta: spend === null ? t.cardCost.spend.noMonth : monthSpanLabel(spend.monthsUsed),
  };
}

function savingsTile(savings: HouseholdSavings): StatTileView {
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

type Entry = { row: CardCostRow; cost: number | null };

function entryFor(institutionId: string, inUse: boolean, figures: HouseholdCardFigures): Entry {
  const base = {
    institutionId,
    href: `/bancos/${institutionId}`,
    name: institutionById(institutionId)?.name ?? institutionId,
    inUse,
  };
  const pricing = referenceProfileOf(institutionId)?.pricing;
  if (pricing === undefined) {
    return {
      cost: null,
      row: {
        ...base,
        cardName: t.cardCost.notSurveyed,
        waivers: [],
        packageLabel: t.cardCost.unknown,
        costLabel: t.cardCost.unknown,
        fullFeeLabel: null,
      },
    };
  }
  const cost = annualCostCentavos(institutionId, pricing, figures);
  return {
    cost,
    row: {
      ...base,
      cardName: pricing.card.name,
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

// Every bank that passes the account-type filter, cheapest first, ties in score
// order (the order `reviewed` already has); banks without pricing come last.
export function buildCardCostView(
  comparison: BankComparison,
  figures: HouseholdCardFigures,
): CardCostView {
  const current = new Set(comparison.current.map((score) => score.institutionId));
  const entries = comparison.reviewed
    .filter((score) => score.unmetRequirements.length === 0)
    .map((score) => entryFor(score.institutionId, current.has(score.institutionId), figures));
  const rank = ({ row, cost }: Entry): number =>
    referenceProfileOf(row.institutionId)?.pricing === undefined
      ? Number.MAX_SAFE_INTEGER
      : (cost ?? 0);
  return {
    spendTile: spendTile(figures.spend),
    savingsTile: savingsTile(figures.savings),
    rows: entries.sort((a, b) => rank(a) - rank(b)).map((entry) => entry.row),
  };
}
