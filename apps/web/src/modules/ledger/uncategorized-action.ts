import { HOUSEHOLD_CURRENCY, startsBeforeCategorizationWindow, type YearMonth } from "@feudo/core";

import { ROUTES } from "@/lib/routes";

import { transactionsHref, type TransactionsRouteBase } from "./href";
import { t } from "./strings";

// Categorizar reads only its own window and the household's currency; rows
// outside either can only be categorized from the transaction list.
export function needsUncategorizedList({
  scopeStart,
  currentMonth,
  currencies,
}: {
  scopeStart: string;
  currentMonth: YearMonth;
  currencies: readonly string[];
}): boolean {
  return (
    startsBeforeCategorizationWindow(scopeStart, currentMonth) ||
    currencies.some((currency) => currency !== HOUSEHOLD_CURRENCY)
  );
}

export function uncategorizedAction(
  needsList: boolean,
  route: TransactionsRouteBase,
): { href: string; label: string } {
  if (!needsList) {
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
