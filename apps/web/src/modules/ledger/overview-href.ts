import type { YearMonth } from "@feudo/core";

import { MONTH_PARAM } from "./href";

const OVERVIEW_PATH = "/visao-geral";

export function overviewHref(month: YearMonth): string {
  return `${OVERVIEW_PATH}?${MONTH_PARAM}=${month}`;
}
