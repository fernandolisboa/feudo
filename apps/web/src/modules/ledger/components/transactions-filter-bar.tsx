import Link from "next/link";
import { Search } from "lucide-react";

import { Button } from "@/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import { Input } from "@/ui/input";
import { interpolate } from "@/lib/interpolate";

import { ROUTES } from "@/lib/routes";
import { transactionsHref, transactionsRouteParams, type TransactionsRouteBase } from "../href";
import type { LedgerAccount } from "../repository";
import { t } from "../strings";
import { AccountFilterSelect } from "./account-filter-select";
import { CategoryFilterSelect } from "./category-filter-select";
import { KindFilterSelect } from "./kind-filter-select";
import { PeriodFilterForm } from "./period-filter-form";
import type { CategoryFilterOption } from "../page-props";

export function TransactionsFilterBar({
  route,
  accounts,
  categoryFilterOptions,
  todayIso,
}: {
  route: TransactionsRouteBase;
  accounts: LedgerAccount[];
  categoryFilterOptions: CategoryFilterOption[];
  todayIso: string;
}) {
  const collapsedFilterCount = [
    route.accountId !== null,
    route.kind !== null,
    route.uncategorizedOnly || route.category !== null,
    route.range !== null,
  ].filter(Boolean).length;
  const hasActiveFilters = collapsedFilterCount > 0 || Boolean(route.search);

  const hiddenParams = transactionsRouteParams({ ...route, page: 1, search: null }).filter(
    ([name]) => name !== "busca" && name !== "pagina",
  );

  return (
    <Collapsible className="mb-4 flex flex-wrap items-center gap-2">
      <form
        action={ROUTES.transactions}
        method="get"
        data-offline-read
        className="min-w-0 flex-1 md:w-auto md:min-w-44 md:flex-[1_1_11rem]"
      >
        {hiddenParams.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div className="relative">
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <label htmlFor="transactions-search" className="sr-only">
            {t.search.label}
          </label>
          <Input
            id="transactions-search"
            name="busca"
            type="search"
            defaultValue={route.search ?? ""}
            placeholder={t.search.placeholder}
            className="w-full pl-8"
          />
        </div>
      </form>
      <CollapsibleTrigger
        className="border-border rounded-md border px-3 text-[13px] md:hidden"
        data-tour="transactions.account"
      >
        {collapsedFilterCount === 0
          ? t.filters.toggle
          : interpolate(t.filters.toggleActive, "{count}", String(collapsedFilterCount))}
      </CollapsibleTrigger>
      {/* Base UI sets `hidden` on a closed panel, which would also hide the
          filters on desktop, where there is no button to open it. */}
      <CollapsibleContent
        keepMounted
        hidden={false}
        className="flex basis-full flex-col gap-2 max-md:data-closed:hidden md:contents"
      >
        <div className="grid grid-cols-2 gap-2 md:contents">
          <div className="col-span-2 md:contents">
            <AccountFilterSelect route={route} accounts={accounts} />
          </div>
          <KindFilterSelect route={route} />
          <CategoryFilterSelect route={route} options={categoryFilterOptions} />
        </div>
        <PeriodFilterForm route={route} todayIso={todayIso} />
      </CollapsibleContent>
      {hasActiveFilters ? (
        <Button
          variant="link"
          size="sm"
          className="max-md:basis-full max-md:justify-start max-md:px-0"
          render={
            <Link
              href={transactionsHref({
                month: route.month,
                range: null,
                accountId: null,
                page: 1,
                uncategorizedOnly: false,
                category: null,
                kind: null,
                search: null,
                pageSize: route.pageSize,
              })}
            />
          }
        >
          {t.filters.clear}
        </Button>
      ) : null}
    </Collapsible>
  );
}
