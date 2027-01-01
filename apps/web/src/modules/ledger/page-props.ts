import {
  formatMoney,
  earliestStart,
  formatYearMonth,
  HOUSEHOLD_CURRENCY,
  isScheduled,
  rulePatternFromDescription,
  sharedStart,
  shiftYearMonth,
  splitScheduled,
  summarizeLedger,
  summarizeScheduled,
  summarizeUncategorized,
  type CalculationStarts,
  type CurrencyAmount,
  type InternalTransfer,
  type IsoDateRange,
  type Kind,
  type ProductCategoryId,
  type TransactionLinkKind,
  type YearMonth,
  yearMonthDayRange,
} from "@feudo/core";

import { recordFinancialDataAccess } from "@/modules/audit";
import { formatIsoDate } from "@/lib/format-date";
import { interpolateAll } from "@/lib/interpolate";
import type { HouseholdSession } from "@/modules/households";
import type { PageSize } from "@/lib/page-size";

import { transactionAmountLabel } from "./amount-label";
import type { SubcategoryOptionGroup } from "./components/categorize-transaction-dialog";
import type { TransactionRowView } from "./components/transactions-table";
import type { LedgerAccount, LedgerTransactionRow } from "./repository";
import type { ResolvedLedgerRow } from "./resolve-ledger-rows";
import { ruleAmountLabel } from "./rule-amount-label";
import { encodeSubcategoryRef } from "./subcategory-ref";
import { t } from "./strings";
import { buildTaxonomyView, type TaxonomyView } from "./taxonomy-view";
import { readFilteredTransactions } from "./transactions-read";
import { needsUncategorizedList } from "./uncategorized-action";
import type { TransactionsSearchParams } from "./validation";

export type UncategorizedSummaryView = { count: number; amountLabel: string };

export type TotalsView = { incomeLabel: string; spendingLabel: string; transferCount: number };

// No label when accounts start on different days.
export type RecordOnlyView = { count: number; startLabel: string | null; all: boolean };

export type CategoryFilterOption = { id: ProductCategoryId; label: string };

export type TransactionsPageProps = {
  householdId: string;
  month: YearMonth;
  monthLabel: string;
  previousMonth: YearMonth;
  nextMonth: YearMonth | null;
  latestMonth: YearMonth;
  range: IsoDateRange | null;
  periodLabel: string | null;
  todayIso: string;
  accounts: LedgerAccount[];
  selectedAccountId: string | null;
  uncategorizedOnly: boolean;
  selectedCategory: ProductCategoryId | null;
  categoryFilterOptions: CategoryFilterOption[];
  selectedKind: Kind | null;
  searchQuery: string | null;
  monthHasTransactions: boolean;
  uncategorized: UncategorizedSummaryView & {
    sinceLabel: string | null;
    needsList: boolean;
  };
  scheduledCount: number;
  totals: TotalsView;
  recordOnly: RecordOnlyView | null;
  categoryGroups: SubcategoryOptionGroup[];
  transactions: TransactionRowView[];
  total: number;
  page: number;
  pageSize: PageSize;
  pageCount: number;
};

// A total with nothing in it still reads as a full sentence rather than an
// empty string: it shows zero in whatever currency the rows the totals are
// computed over actually use (the month's rows for the selected account, not
// the page's uncategorized-filtered list, design contract's #16 review round
// 2 item 8), so a household that only ever sees USD accounts doesn't get a
// stray "R$ 0,00", and only falls back to BRL when there is nothing to take
// a currency from.
function fallbackCurrency(rows: readonly { currency: string }[]): string {
  const currencies = [...new Set(rows.map((row) => row.currency))].sort((a, b) =>
    a.localeCompare(b),
  );
  return currencies[0] ?? HOUSEHOLD_CURRENCY;
}

function amountsLabel(amounts: readonly CurrencyAmount[], currency: string): string {
  if (amounts.length === 0) {
    return formatMoney({ amountCentavos: 0, currency });
  }
  return amounts.map(formatMoney).join(" + ");
}

function pairTooltip(counterpart: LedgerTransactionRow): string {
  return interpolateAll(t.category.transferTooltip.pair, {
    institution: counterpart.institutionName,
    account: counterpart.accountName,
    date: formatIsoDate(counterpart.date),
  });
}

function transferTooltip(
  internalTransfer: InternalTransfer,
  rowById: ReadonlyMap<string, LedgerTransactionRow>,
): string {
  if (internalTransfer.source === "mark") {
    return t.category.transferTooltip.mark;
  }
  const counterpart = rowById.get(internalTransfer.counterpartId);
  return counterpart ? pairTooltip(counterpart) : t.category.sources.internal_transfer;
}

// Shown on both /transacoes (the row's small indicator) and inside its
// dialog (the counterpart section and "Desfazer vínculo"), for either link
// kind: a funding link changes no categorization, so this is the only trace
// of it a member sees next to the row.
export type LinkedCounterpartView = {
  kind: TransactionLinkKind;
  description: string;
  amountLabel: string;
  dateLabel: string;
  ariaLabel: string;
};

function linkedCounterpartView(
  row: ResolvedLedgerRow,
  rowById: ReadonlyMap<string, LedgerTransactionRow>,
): LinkedCounterpartView | null {
  if (row.link === null) {
    return null;
  }
  const counterpart = rowById.get(row.link.counterpartId);
  if (!counterpart) {
    return null;
  }
  const amountLabel = transactionAmountLabel(counterpart);
  const dateLabel = formatIsoDate(counterpart.date);
  return {
    kind: row.link.kind,
    description: counterpart.description,
    amountLabel,
    dateLabel,
    ariaLabel: interpolateAll(t.category.linkIndicator, {
      description: counterpart.description,
      amount: amountLabel,
      date: dateLabel,
    }),
  };
}

function toRowView(
  row: ResolvedLedgerRow,
  taxonomy: TaxonomyView,
  rowById: ReadonlyMap<string, LedgerTransactionRow>,
  todayIso: string,
): TransactionRowView {
  const label = row.categorization ? taxonomy.labelOf(row.categorization.subcategory) : null;
  const amountLabel = transactionAmountLabel(row);
  const sourceLabel = row.internalTransfer
    ? transferTooltip(row.internalTransfer, rowById)
    : row.categorization
      ? t.category.sources[row.categorization.source]
      : null;
  const manualLabel = row.manual ? taxonomy.labelOf(row.manual) : null;
  const link = linkedCounterpartView(row, rowById);
  return {
    id: row.id,
    date: row.date,
    scheduled: isScheduled(row.date, todayIso),
    description: row.description,
    amountCentavos: row.amountCentavos,
    type: row.type,
    currency: row.currency,
    accountName: row.accountName,
    institutionName: row.institutionName,
    category:
      row.categorization && label && sourceLabel
        ? { label: label.label, categoryLabel: label.categoryLabel, sourceLabel }
        : null,
    link,
    categorize: {
      id: row.id,
      description: row.description,
      amountLabel,
      type: row.type,
      // The manual choice a member stored always wins the prefill, so saving
      // the dialog again never overwrites it with a derived transfer
      // subcategory (design contract's #16 review, item 9).
      subcategoryValue:
        row.manual && manualLabel
          ? encodeSubcategoryRef(row.manual)
          : row.categorization && label
            ? encodeSubcategoryRef(row.categorization.subcategory)
            : null,
      isCategorized: row.categorization !== null,
      isManual: row.manual !== null,
      isInternalTransfer: row.internalTransfer !== null,
      hasTransferMark: row.transferMark !== null,
      suggestedPattern: rulePatternFromDescription(row.description),
      ruleAmountLabel: ruleAmountLabel(row),
      link,
    },
  };
}

function toLineItem(row: ResolvedLedgerRow) {
  return {
    kind: row.kind,
    type: row.type,
    amount: { amountCentavos: row.amountCentavos, currency: row.currency },
  };
}

// The date only when it is everyone's: with different ones it would promise
// rows that some account does not count yet.
function startWithin(starts: CalculationStarts, period: IsoDateRange): string | null {
  const analysisStart = sharedStart(starts).differ ? null : earliestStart(starts);
  if (analysisStart === null || analysisStart <= period.from || analysisStart > period.to) {
    return null;
  }
  return formatIsoDate(analysisStart);
}

function recordOnlyView(
  filteredCount: number,
  countedCount: number,
  starts: CalculationStarts,
): RecordOnlyView | null {
  const count = filteredCount - countedCount;
  if (count === 0) return null;
  const shared = sharedStart(starts);
  return {
    count,
    startLabel: shared.differ || shared.start === null ? null : formatIsoDate(shared.start),
    all: countedCount === 0,
  };
}

// Everything /transacoes renders, so the page stays a composition of this
// slice's components (ADR-0011). The URL is read by readFilteredTransactions
// (month clamp, account and filters); a page past the last one lands on the
// last. Rows before their account's start are listed like any other, but the
// totals and the uncategorized notice leave them out. Pairing and
// categorization are both resolved by readHouseholdLedger, the one read
// path shared with Regras (design contract's #16 review, item 3). The
// audit write (ADR-0008, amended 2026-10-03 #27) happens only after the
// read below succeeds, not concurrently with it: a failed read records
// nothing, and a failed write still fails this call.
export async function getTransactionsPageProps(
  session: HouseholdSession,
  searchParams: TransactionsSearchParams,
  now: Date = new Date(),
): Promise<TransactionsPageProps> {
  const props = await buildTransactionsPageProps(session, searchParams, now);
  await recordFinancialDataAccess(session, "transactions");
  return props;
}

async function buildTransactionsPageProps(
  session: HouseholdSession,
  searchParams: TransactionsSearchParams,
  now: Date,
): Promise<TransactionsPageProps> {
  const {
    currentMonth,
    month,
    range,
    todayIso,
    starts,
    accounts,
    selectedAccountId,
    uncategorizedOnly,
    selectedCategory,
    selectedKind,
    searchQuery,
    requestedPage,
    pageSize,
    kinds,
    monthRows,
    padded,
    filteredRows,
    listed,
  } = await readFilteredTransactions(session, searchParams, now);
  const taxonomy = buildTaxonomyView(kinds);
  const rowById = new Map(padded.map((row) => [row.id, row]));

  const countedFilteredRows = filteredRows.filter((row) => row.counted);

  const summary = summarizeUncategorized(
    splitScheduled(monthRows, todayIso)
      .posted.filter((row) => row.counted)
      .map((row) => ({
        categorization: row.categorization,
        amount: { amountCentavos: row.amountCentavos, currency: row.currency },
      })),
  );
  const { posted, scheduled } = splitScheduled(countedFilteredRows, todayIso);
  const totals = summarizeLedger(posted.map(toLineItem));
  const { transferCount } = summarizeLedger(countedFilteredRows.map(toLineItem));
  const total = listed.length;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, lastPage);
  const start = (page - 1) * pageSize;
  const totalsCurrency = fallbackCurrency(monthRows);
  const periodLabel = range
    ? interpolateAll(t.period.rangeLabel, {
        from: formatIsoDate(range.from),
        to: formatIsoDate(range.to),
      })
    : null;

  return {
    householdId: session.householdId,
    month,
    monthLabel: formatYearMonth(month),
    previousMonth: shiftYearMonth(month, -1),
    nextMonth: month < currentMonth ? shiftYearMonth(month, 1) : null,
    latestMonth: currentMonth,
    range,
    periodLabel,
    todayIso,
    accounts,
    selectedAccountId,
    uncategorizedOnly,
    selectedCategory,
    categoryFilterOptions: taxonomy.categories.map((category) => ({
      id: category.categoryId,
      label: category.label,
    })),
    selectedKind,
    searchQuery,
    monthHasTransactions: monthRows.length > 0,
    uncategorized: {
      count: summary.count,
      amountLabel: summary.totals.map(formatMoney).join(" + "),
      sinceLabel: startWithin(starts, range ?? yearMonthDayRange(month)),
      needsList: needsUncategorizedList({
        scopeStart: range?.from ?? yearMonthDayRange(month).from,
        currentMonth,
        currencies: summary.totals.map((total) => total.currency),
      }),
    },
    scheduledCount: summarizeScheduled(scheduled).count,
    totals: {
      incomeLabel: amountsLabel(totals.income, totalsCurrency),
      spendingLabel: amountsLabel(totals.spending, totalsCurrency),
      transferCount,
    },
    recordOnly: recordOnlyView(filteredRows.length, countedFilteredRows.length, starts),
    categoryGroups: taxonomy.categories.map((category) => ({
      label: category.label,
      options: category.subcategories.map(({ value, label }) => ({ value, label })),
    })),
    transactions: listed
      .slice(start, start + pageSize)
      .map((row) => toRowView(row, taxonomy, rowById, todayIso)),
    total,
    page,
    pageSize,
    pageCount: lastPage,
  };
}
