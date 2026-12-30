// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../actions", () => ({
  addSubcategoryAction: vi.fn(),
  categorizeTransactionAction: vi.fn(),
  changeSubcategoryKindAction: vi.fn(),
  clearTransferMarkAction: vi.fn(),
  removeRuleAction: vi.fn(),
  resetTransactionCategoryAction: vi.fn(),
  setTransferMarkAction: vi.fn(),
  undoLinkAction: vi.fn(),
}));

import { TOURS } from "@/modules/shell/test/tours";

import type { TransactionsPageProps } from "../page-props";
import { CategoriesView } from "./categories-view";
import { TransactionsView } from "./transactions-view";

afterEach(() => {
  cleanup();
});

function expectEveryTarget(container: HTMLElement, targets: string[]): void {
  for (const target of targets) {
    expect(container.querySelector(`[data-tour="${target}"]`), target).not.toBeNull();
  }
}

const transactionsProps: TransactionsPageProps = {
  householdId: "household-1",
  month: "2026-09",
  monthLabel: "setembro de 2026",
  previousMonth: "2026-08",
  nextMonth: null,
  latestMonth: "2026-09",
  range: null,
  periodLabel: null,
  todayIso: "2026-10-17",
  accounts: [{ id: "acc-1", name: "Conta corrente", institutionName: "Banco Fixture" }],
  selectedAccountId: null,
  uncategorizedOnly: false,
  selectedCategory: null,
  categoryFilterOptions: [],
  selectedKind: null,
  searchQuery: null,
  monthHasTransactions: true,
  uncategorized: {
    count: 0,
    amountLabel: "R$ 0,00",
    sinceLabel: null,
    needsList: false,
  },
  scheduledCount: 0,
  totals: { incomeLabel: "R$ 0,00", spendingLabel: "R$ 50,00", transferCount: 0 },
  recordOnly: null,
  categoryGroups: [],
  transactions: [
    {
      id: "tx-1",
      date: "2026-09-15",
      description: "COMPRA NO MERCADO",
      amountCentavos: -5000,
      type: "debit",
      scheduled: false,
      currency: "BRL",
      accountName: "Conta corrente",
      institutionName: "Banco Fixture",
      category: null,
      link: null,
      categorize: {
        id: "tx-1",
        description: "COMPRA NO MERCADO",
        amountLabel: "R$ 50,00",
        type: "debit",
        subcategoryValue: null,
        isCategorized: false,
        isManual: false,
        isInternalTransfer: false,
        hasTransferMark: false,
        suggestedPattern: "COMPRA NO MERCADO",
        ruleAmountLabel: "R$ 100,00",
        link: null,
      },
    },
  ],
  total: 1,
  page: 1,
  pageSize: 20,
  pageCount: 1,
};

describe("guided tour targets", () => {
  it("renders every target of the transactions tour on a month with transactions", () => {
    const { container } = render(<TransactionsView {...transactionsProps} />);

    expectEveryTarget(
      container,
      TOURS.transactions.steps.map((step) => step.target),
    );
  });

  it("renders every target of the categories tour, even before the household has rules", () => {
    const { container } = render(
      <CategoriesView
        householdId="household-1"
        rules={[]}
        suggestions={[]}
        categories={[
          {
            categoryId: "food",
            label: "Alimentação",
            subcategories: [
              {
                value: "product:food.groceries",
                ref: { type: "product", id: "food.groceries" },
                label: "Mercado",
                kind: "variable",
                defaultKind: "variable",
              },
            ],
          },
        ]}
      />,
    );

    expectEveryTarget(
      container,
      TOURS.categories.steps.map((step) => step.target),
    );
  });
});
