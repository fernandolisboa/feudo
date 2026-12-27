import { parseYearMonth, shiftYearMonth, type YearMonth } from "./year-month";

export function isCounted(date: string, analysisStart: string | null): boolean {
  return analysisStart === null || date >= analysisStart;
}

export function firstCountedMonth(analysisStart: string): YearMonth {
  return parseYearMonth(analysisStart.slice(0, 7));
}

export function firstCompleteMonth(analysisStart: string): YearMonth {
  const startMonth = firstCountedMonth(analysisStart);
  return analysisStart.endsWith("-01") ? startMonth : shiftYearMonth(startMonth, 1);
}
