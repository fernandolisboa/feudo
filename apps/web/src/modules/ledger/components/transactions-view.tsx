import Link from "next/link";
import { Landmark } from "lucide-react";

import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { PageHeader } from "@/ui/page-header";
import { PageNav, paginationStatus } from "@/ui/page-nav";
import { PageNumbers } from "@/ui/page-numbers";
import { SMALLEST_PAGE_SIZE } from "@/lib/page-size";
import { interpolate, interpolateAll } from "@/lib/interpolate";

import { ROUTES } from "@/lib/routes";
import { transactionsHref, type TransactionsRouteBase } from "../href";
import type { TransactionsPageProps } from "../page-props";
import { MonthSwitcher } from "./month-switcher";
import { PeriodSwitcher } from "./period-switcher";
import { SpreadsheetMenu } from "./spreadsheet-menu";
import { TransactionsFilterBar } from "./transactions-filter-bar";
import { TransactionsPageSizeSelect } from "./transactions-page-size-select";
import { TransactionsTable } from "./transactions-table";
import { t } from "../strings";

function scopeToken(isRange: boolean): "{month}" | "{period}" {
  return isRange ? "{period}" : "{month}";
}

function headline(
  total: number,
  scopeLabel: string,
  isRange: boolean,
  uncategorizedOnly: boolean,
  hasOtherFilters: boolean,
): string {
  const token = scopeToken(isRange);
  const table = isRange ? t.headline.range : t.headline;
  const uncategorizedTable = isRange ? t.uncategorizedHeadlineRange : t.uncategorizedHeadline;
  const copy = hasOtherFilters ? table.found : uncategorizedOnly ? uncategorizedTable : table;
  if (total === 0) {
    return interpolate(copy.none, token, scopeLabel);
  }
  if (total === 1) {
    return interpolate(copy.one, token, scopeLabel);
  }
  return interpolate(interpolate(copy.many, "{count}", String(total)), token, scopeLabel);
}

function emptyStateMessage(
  hasOtherFilters: boolean,
  uncategorizedOnly: boolean,
  monthHasTransactions: boolean,
  scopeLabel: string,
  isRange: boolean,
): string | null {
  const token = scopeToken(isRange);
  if (hasOtherFilters && monthHasTransactions) {
    return interpolate(isRange ? t.empty.noMatchesRange : t.empty.noMatches, token, scopeLabel);
  }
  if (uncategorizedOnly && monthHasTransactions) {
    return null;
  }
  return interpolate(
    isRange ? t.empty.noTransactionsRange : t.empty.noTransactions,
    token,
    scopeLabel,
  );
}

function uncategorizedMessage(
  { count, amountLabel, sinceLabel }: TransactionsPageProps["uncategorized"],
  scopeLabel: string,
  isRange: boolean,
): string {
  const counts = { count: String(count), amount: amountLabel };
  if (sinceLabel !== null) {
    const copy = count === 1 ? t.uncategorizedSince.one : t.uncategorizedSince.many;
    return interpolateAll(copy, { ...counts, scope: scopeLabel, date: sinceLabel });
  }
  const table = isRange ? t.uncategorizedRange : t.uncategorized;
  const copy = count === 1 ? table.one : table.many;
  return interpolate(interpolateAll(copy, counts), scopeToken(isRange), scopeLabel);
}

function totalsLine(totals: TransactionsPageProps["totals"]): string {
  const parts = [
    interpolate(t.totals.income, "{amount}", totals.incomeLabel),
    interpolate(t.totals.spending, "{amount}", totals.spendingLabel),
  ];
  if (totals.transferCount > 0) {
    parts.push(
      totals.transferCount === 1
        ? t.totals.transfersOne
        : interpolate(t.totals.transfersMany, "{count}", String(totals.transferCount)),
    );
  }
  return parts.join(" · ");
}

function categorizeAction(
  route: TransactionsRouteBase,
  beforeCategorizationWindow: boolean,
): { href: string; label: string } {
  if (!beforeCategorizationWindow) {
    return { href: ROUTES.categorize, label: t.uncategorized.show };
  }
  return {
    href: transactionsHref({
      ...route,
      page: 1,
      uncategorizedOnly: true,
      category: null,
      kind: null,
      search: null,
    }),
    label: t.uncategorized.showList,
  };
}

function recordOnlyLine({ count, startLabel }: NonNullable<TransactionsPageProps["recordOnly"]>) {
  return interpolateAll(count === 1 ? t.totals.beforeStartOne : t.totals.beforeStartMany, {
    count: String(count),
    date: startLabel,
  });
}

export function TransactionsView({
  month,
  monthLabel,
  previousMonth,
  nextMonth,
  latestMonth,
  range,
  periodLabel,
  todayIso,
  accounts,
  selectedAccountId,
  uncategorizedOnly,
  selectedCategory,
  categoryFilterOptions,
  selectedKind,
  searchQuery,
  monthHasTransactions,
  uncategorized,
  totals,
  scheduledCount,
  recordOnly,
  categoryGroups,
  transactions,
  total,
  page,
  pageSize,
  pageCount,
}: TransactionsPageProps) {
  const isRange = range !== null;
  const hasOtherFilters =
    selectedCategory !== null || selectedKind !== null || searchQuery !== null;
  const route: TransactionsRouteBase = {
    month,
    range,
    accountId: selectedAccountId,
    uncategorizedOnly,
    category: selectedCategory,
    kind: selectedKind,
    search: searchQuery,
    pageSize,
  };
  const scopeLabel = periodLabel ?? monthLabel;
  const categorize = categorizeAction(route, uncategorized.beforeCategorizationWindow);
  const emptyMessage =
    transactions.length === 0
      ? emptyStateMessage(
          hasOtherFilters,
          uncategorizedOnly,
          monthHasTransactions,
          scopeLabel,
          isRange,
        )
      : null;

  return (
    <>
      <PageHeader
        overline={`${t.overline} · ${scopeLabel}`}
        title={headline(total, scopeLabel, isRange, uncategorizedOnly, hasOtherFilters)}
        actions={
          <>
            {range ? (
              <PeriodSwitcher
                tourTarget="transactions.month"
                periodLabel={periodLabel ?? ""}
                viewByMonthHref={transactionsHref({ ...route, range: null, page: 1 })}
              />
            ) : (
              <MonthSwitcher
                tourTarget="transactions.month"
                month={month}
                monthLabel={monthLabel}
                latestMonth={latestMonth}
                monthHref={transactionsHref({ ...route, page: 1 })}
                previousHref={transactionsHref({ ...route, month: previousMonth, page: 1 })}
                nextHref={
                  nextMonth ? transactionsHref({ ...route, month: nextMonth, page: 1 }) : null
                }
              />
            )}
            {total > 0 ? <SpreadsheetMenu view={route} total={total} /> : null}
          </>
        }
      />
      {accounts.length > 0 ? (
        <TransactionsFilterBar
          route={route}
          accounts={accounts}
          categoryFilterOptions={categoryFilterOptions}
          todayIso={todayIso}
        />
      ) : null}
      {accounts.length > 0 ? (
        <p
          className="text-muted-foreground mb-3 text-[13px] tabular-nums"
          data-tour="transactions.totals"
        >
          {recordOnly?.all ? null : <span className="block">{totalsLine(totals)}</span>}
          {scheduledCount > 0 ? (
            <span className="block">
              {scheduledCount === 1
                ? t.totals.scheduledOne
                : interpolate(t.totals.scheduledMany, "{count}", String(scheduledCount))}
            </span>
          ) : null}
          {recordOnly ? <span className="block">{recordOnlyLine(recordOnly)}</span> : null}
        </p>
      ) : null}
      {uncategorized.count > 0 && !uncategorizedOnly ? (
        <Notice
          action={
            <Button size="sm" render={<Link href={categorize.href} />}>
              {categorize.label}
            </Button>
          }
        >
          {uncategorizedMessage(uncategorized, scopeLabel, isRange)}
        </Notice>
      ) : null}
      {accounts.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="font-heading text-[18px]">{t.empty.noAccounts}</p>
          <Button render={<Link href={ROUTES.connectBank} />}>
            <Landmark className="size-4" />
            {t.empty.connectAction}
          </Button>
        </div>
      ) : transactions.length === 0 ? (
        emptyMessage !== null ? (
          <p className="font-heading text-[18px]">{emptyMessage}</p>
        ) : null
      ) : (
        <>
          <TransactionsTable transactions={transactions} groups={categoryGroups} />
          {total > SMALLEST_PAGE_SIZE ? (
            <PageNav
              label={t.pagination.label}
              status={paginationStatus(t.pagination.status, page, pageCount, total)}
              pageSize={<TransactionsPageSizeSelect route={{ ...route, page }} />}
              pages={
                pageCount > 1 ? (
                  <PageNumbers
                    page={page}
                    pageCount={pageCount}
                    labels={t.pagination}
                    hrefFor={(target) => transactionsHref({ ...route, page: target })}
                  />
                ) : null
              }
            />
          ) : null}
        </>
      )}
    </>
  );
}
