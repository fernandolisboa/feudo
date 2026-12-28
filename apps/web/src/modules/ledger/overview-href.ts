import type { YearMonth } from "@feudo/core";

import { ROUTES } from "@/lib/routes";

import { MONTH_PARAM } from "./href";

export function overviewHref(month: YearMonth): string {
  return `${ROUTES.finances}?${MONTH_PARAM}=${month}`;
}
