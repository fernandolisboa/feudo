import Link from "next/link";
import { Landmark } from "lucide-react";
import { formatBasisPointsPercent } from "@feudo/core";

import { Button } from "@/ui/button";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { interpolate, interpolateAll } from "@/lib/interpolate";

import { ROUTES } from "@/lib/routes";
import { overviewHref } from "../overview-href";
import type { OverviewPageProps } from "../overview-page-props";
import { t } from "../strings";
import { BarList } from "./bar-list";
import { MonthlyBars } from "./monthly-bars";
import { MonthSwitcher } from "./month-switcher";

function withProgress(sentence: string, inProgress: boolean): string {
  if (!inProgress) {
    return sentence;
  }
  return `${sentence.slice(0, -1)} ${t.overview.inProgressSuffix}.`;
}

function headline({
  incomeCentavos,
  savingsRateBasisPoints,
  spendingCentavos,
  monthLabel,
  inProgress,
  tiles,
}: OverviewPageProps): string {
  if (savingsRateBasisPoints === null) {
    if (incomeCentavos === 0 && spendingCentavos <= 0) {
      return withProgress(
        interpolate(t.overview.headline.noActivity, "{month}", monthLabel),
        inProgress,
      );
    }
    if (spendingCentavos <= 0) {
      return withProgress(
        interpolateAll(t.overview.headline.negativeIncome, {
          amount: tiles.income.value,
          month: monthLabel,
        }),
        inProgress,
      );
    }
    return withProgress(
      interpolateAll(t.overview.headline.noIncome, {
        amount: tiles.spending.value,
        month: monthLabel,
      }),
      inProgress,
    );
  }
  if (savingsRateBasisPoints < 0) {
    return withProgress(
      interpolate(t.overview.headline.overspent, "{month}", monthLabel),
      inProgress,
    );
  }
  return withProgress(
    interpolateAll(t.overview.headline.kept, {
      percent: formatBasisPointsPercent(savingsRateBasisPoints),
      month: monthLabel,
    }),
    inProgress,
  );
}

export function OverviewSummary({
  hasAccounts,
  hasOtherCurrencyRows,
  tiles,
  categorySpending,
  series,
  partialStartLabel,
}: OverviewPageProps) {
  if (!hasAccounts) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="font-heading text-[18px]">{t.overview.empty.noAccounts}</p>
        <Button render={<Link href={ROUTES.connectBank} />}>
          <Landmark className="size-4" />
          {t.overview.empty.connectAction}
        </Button>
      </div>
    );
  }

  return (
    <>
      {partialStartLabel !== null ? (
        <p className="text-muted-foreground mb-4 text-[13px] tabular-nums">
          {interpolate(t.overview.partialStart, "{date}", partialStartLabel)}
        </p>
      ) : null}
      {hasOtherCurrencyRows ? (
        <p className="text-muted-foreground mb-4 text-[13px]">{t.overview.otherCurrencyNotice}</p>
      ) : null}

      <div className="bg-border mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-4">
        <StatTile {...tiles.income} />
        <StatTile {...tiles.spending} />
        <StatTile {...tiles.savingsRate} />
        <StatTile {...tiles.averageFixedCost} />
      </div>

      <div className="grid gap-8 md:grid-cols-[1fr_1.25fr]">
        <section>
          <SectionHeader title={t.overview.categorySpending.title} />
          {categorySpending.length === 0 ? (
            <p className="text-muted-foreground text-[13px]">{t.overview.categorySpending.empty}</p>
          ) : (
            <BarList items={categorySpending} />
          )}
        </section>
        <section>
          <SectionHeader title={t.overview.chart.title} />
          <MonthlyBars points={series} />
        </section>
      </div>
    </>
  );
}

export function OverviewHeader(props: OverviewPageProps) {
  return (
    <PageHeader
      overline={`${t.overview.overline} · ${props.monthLabel}`}
      title={headline(props)}
      actions={
        <MonthSwitcher
          month={props.month}
          monthLabel={props.monthLabel}
          latestMonth={props.latestMonth}
          earliestMonth={props.earliestMonth}
          monthHref={overviewHref(props.month)}
          previousHref={props.previousMonth ? overviewHref(props.previousMonth) : null}
          nextHref={props.nextMonth ? overviewHref(props.nextMonth) : null}
        />
      }
    />
  );
}
