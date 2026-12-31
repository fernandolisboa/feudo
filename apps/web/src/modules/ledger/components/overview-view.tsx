import Link from "next/link";
import { Landmark } from "lucide-react";
import { formatBasisPointsPercent } from "@feudo/core";

import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { interpolate, interpolateAll } from "@/lib/interpolate";

import { ROUTES } from "@/lib/routes";
import { DEFAULT_TRANSACTIONS_PAGE_SIZE } from "../href";
import { overviewHref } from "../overview-href";
import type { OverviewPageProps } from "../overview-page-props";
import { t } from "../strings";
import { uncategorizedAction } from "../uncategorized-action";
import { EmptyState } from "./empty-state";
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

function UncategorizedNotice({
  month,
  monthLabel,
  uncategorized,
}: Pick<OverviewPageProps, "month" | "monthLabel" | "uncategorized">) {
  const action = uncategorizedAction(uncategorized.needsList, {
    month,
    range: null,
    accountId: null,
    uncategorizedOnly: false,
    category: null,
    kind: null,
    search: null,
    pageSize: DEFAULT_TRANSACTIONS_PAGE_SIZE,
  });
  const copy =
    uncategorized.count === 1 ? t.overview.uncategorized.one : t.overview.uncategorized.many;
  return (
    <Notice
      action={
        <Button size="sm" render={<Link href={action.href} />}>
          {action.label}
        </Button>
      }
    >
      {interpolateAll(copy, {
        count: String(uncategorized.count),
        month: monthLabel,
        amount: uncategorized.amountLabel,
      })}
    </Notice>
  );
}

function scheduledLine({
  count,
  outgoingLabel,
  incomingLabel,
  otherCurrenciesScheduled,
}: OverviewPageProps["scheduled"]) {
  const amounts = [
    outgoingLabel === null
      ? null
      : interpolate(t.overview.scheduled.outgoing, "{amount}", outgoingLabel),
    incomingLabel === null
      ? null
      : interpolate(t.overview.scheduled.incoming, "{amount}", incomingLabel),
  ]
    .filter((part) => part !== null)
    .join(` ${t.overview.scheduled.and} `);
  const sentences = otherCurrenciesScheduled
    ? t.overview.scheduled.householdCurrency
    : t.overview.scheduled;
  const copy = count === 1 ? sentences.one : sentences.many;
  return interpolateAll(copy, {
    count: String(count),
    amounts: amounts === "" ? "" : ` (${amounts})`,
  });
}

export function OverviewSummary({
  month,
  monthLabel,
  uncategorized,
  scheduled,
  hasAccounts,
  hasOtherCurrencyRows,
  tiles,
  categorySpending,
  series,
  partialStartLabel,
}: OverviewPageProps) {
  if (!hasAccounts) {
    return (
      <EmptyState
        body={t.overview.empty.noAccounts}
        action={
          <Button render={<Link href={ROUTES.connectBank} />}>
            <Landmark className="size-4" />
            {t.overview.empty.connectAction}
          </Button>
        }
      />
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
      {uncategorized.count > 0 ? (
        <UncategorizedNotice month={month} monthLabel={monthLabel} uncategorized={uncategorized} />
      ) : null}
      {scheduled.count > 0 ? (
        <p className="text-muted-foreground mb-4 text-[13px] tabular-nums">
          {scheduledLine(scheduled)}
        </p>
      ) : null}

      <div className="@container mb-8">
        <div
          data-testid="overview-tiles"
          className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border @[44rem]:grid-cols-4"
        >
          <StatTile {...tiles.income} />
          <StatTile {...tiles.spending} />
          <StatTile {...tiles.savingsRate} />
          <StatTile {...tiles.averageFixedCost} />
        </div>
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
          <MonthlyBars key={month} points={series} />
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
