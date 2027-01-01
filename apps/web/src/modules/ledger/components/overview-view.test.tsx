// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import type { OverviewPageProps } from "../overview-page-props";
import { t } from "../strings";
import { OverviewHeader, OverviewSummary } from "./overview-view";

function Overview(props: OverviewPageProps) {
  return (
    <>
      <OverviewHeader {...props} />
      <OverviewSummary {...props} />
    </>
  );
}

function buildProps(overrides: Partial<OverviewPageProps> = {}): OverviewPageProps {
  return {
    month: "2026-09",
    monthLabel: "setembro de 2026",
    previousMonth: "2026-08",
    nextMonth: null,
    earliestMonth: null,
    analysisStart: null,
    analysisStartScope: "everyone",
    averageDatedApart: false,
    startNotice: null,
    latestMonth: "2026-09",
    hasAccounts: true,
    inProgress: false,
    incomeCentavos: 850000,
    spendingCentavos: 119280,
    savingsRateBasisPoints: 8597,
    uncategorized: { count: 0, amountLabel: "R$ 0,00", needsList: false },
    scheduled: {
      count: 0,
      outgoingLabel: null,
      incomingLabel: null,
      otherCurrenciesScheduled: false,
    },
    hasOtherCurrencyRows: false,
    tiles: {
      income: { label: t.overview.tiles.income, value: "R$ 8.500,00", meta: null },
      spending: {
        label: t.overview.tiles.spending,
        value: "R$ 1.192,80",
        meta: "Fixos R$ 980,50 · Variáveis R$ 212,30",
      },
      savingsRate: { label: t.overview.tiles.savingsRate, value: "86%", meta: null },
      averageFixedCost: {
        label: t.overview.tiles.averageFixedCost,
        value: "R$ 980,50",
        meta: "média de 3 meses",
      },
    },
    categorySpending: [
      { key: "housing", label: "Moradia", amountLabel: "R$ 980,50", fraction: 1 },
      { key: "food", label: "Alimentação", amountLabel: "R$ 212,30", fraction: 0.22 },
    ],
    series: [
      {
        month: "2026-09",
        shortLabel: "set",
        monthLabel: "setembro de 2026",
        incomeCentavos: 850000,
        spendingCentavos: 119280,
        incomeAmountLabel: "R$ 8.500,00",
        spendingAmountLabel: "R$ 1.192,80",
        incomeCompactLabel: "8,5 mil",
        spendingCompactLabel: "1,2 mil",
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("OverviewHeader and OverviewSummary", () => {
  it("shows the empty state and no tiles when the household has no accounts", () => {
    render(<Overview {...buildProps({ hasAccounts: false })} />);

    expect(screen.getByText(t.overview.empty.noAccounts)).not.toBeNull();
    expect(screen.getByRole("link", { name: /conectar banco/i }).getAttribute("href")).toBe(
      "/conectar-banco",
    );
    expect(screen.queryByText(t.overview.tiles.income)).toBeNull();
  });

  it("states how much of the income the household kept, with a percentage tile", () => {
    render(<Overview {...buildProps()} />);

    expect(
      screen.getByRole("heading", {
        name: "A casa guardou 86% da renda em setembro de 2026.",
      }),
    ).not.toBeNull();
    expect(screen.getByText("86%")).not.toBeNull();
  });

  it("says the household spent more than it received when the savings rate is negative", () => {
    render(<Overview {...buildProps({ savingsRateBasisPoints: -500 })} />);

    expect(
      screen.getByRole("heading", {
        name: "A casa gastou mais do que recebeu em setembro de 2026.",
      }),
    ).not.toBeNull();
  });

  it("names the spending with no income when the household has none registered", () => {
    render(
      <Overview
        {...buildProps({
          savingsRateBasisPoints: null,
          incomeCentavos: 0,
          spendingCentavos: 119280,
        })}
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: "A casa gastou R$ 1.192,80 em setembro de 2026 sem nenhuma renda registrada.",
      }),
    ).not.toBeNull();
  });

  it("says nothing was registered when there is no income and no spending", () => {
    render(
      <Overview
        {...buildProps({ savingsRateBasisPoints: null, incomeCentavos: 0, spendingCentavos: 0 })}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Nada foi registrado em setembro de 2026." }),
    ).not.toBeNull();
  });

  it("names the negative income when income is negative and there is no spending", () => {
    render(
      <Overview
        {...buildProps({
          savingsRateBasisPoints: null,
          incomeCentavos: -50000,
          spendingCentavos: 0,
          tiles: {
            income: { label: t.overview.tiles.income, value: "-R$ 500,00", meta: null },
            spending: { label: t.overview.tiles.spending, value: "R$ 0,00", meta: null },
            savingsRate: {
              label: t.overview.tiles.savingsRate,
              value: "—",
              meta: t.overview.tiles.savingsRateNoIncome,
            },
            averageFixedCost: {
              label: t.overview.tiles.averageFixedCost,
              value: "—",
              meta: t.overview.tiles.averageFixedCostNoHistory,
            },
          },
        })}
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: "A renda da casa ficou negativa em setembro de 2026 (-R$ 500,00), sem gastos registrados.",
      }),
    ).not.toBeNull();
  });

  it("appends the in-progress suffix for the current month", () => {
    render(<Overview {...buildProps({ inProgress: true })} />);

    expect(
      screen.getByRole("heading", {
        name: "A casa guardou 86% da renda em setembro de 2026 até agora.",
      }),
    ).not.toBeNull();
  });

  it("shows a calm sentence instead of an empty bar list when nothing was categorized", () => {
    render(<Overview {...buildProps({ categorySpending: [] })} />);

    expect(screen.getByText(t.overview.categorySpending.empty)).not.toBeNull();
  });

  it("shows the other-currency notice when the month has rows in another currency", () => {
    render(<Overview {...buildProps({ hasOtherCurrencyRows: true })} />);

    expect(screen.getByText(t.overview.otherCurrencyNotice)).not.toBeNull();
  });

  it("does not show the other-currency notice when every row is in the household's currency", () => {
    render(<Overview {...buildProps({ hasOtherCurrencyRows: false })} />);

    expect(screen.queryByText(t.overview.otherCurrencyNotice)).toBeNull();
  });
});

describe("Overview near the analysis start", () => {
  it("says from which day a partial start month counts and stops the month switcher there", () => {
    render(
      <Overview
        {...buildProps({
          startNotice: "Contando a partir de 10/09/2026.",
          earliestMonth: "2026-09",
          previousMonth: null,
        })}
      />,
    );

    expect(screen.getByText("Contando a partir de 10/09/2026.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Mês anterior" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("heading", { name: "Mês a mês" })).not.toBeNull();
  });

  it("says nothing about the start on any other month", () => {
    render(<Overview {...buildProps()} />);

    expect(screen.queryByText(/^Contando a partir de/)).toBeNull();
  });
});

describe("OverviewSummary notices", () => {
  it("says how much is left without a category and leads to guided categorization", () => {
    render(
      <Overview
        {...buildProps({
          uncategorized: { count: 2, amountLabel: "R$ 150,00", needsList: false },
        })}
      />,
    );

    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("2 transações de setembro de 2026");
    expect(notice.textContent).toContain("R$ 150,00");
    const link = within(notice).getByRole("link", { name: "Categorizar uma a uma" });
    expect(link.getAttribute("href")).toBe("/transacoes/categorizar");
  });

  it("leads a month older than the categorization window to its uncategorized list", () => {
    render(
      <Overview
        {...buildProps({
          month: "2026-01",
          monthLabel: "janeiro de 2026",
          uncategorized: { count: 1, amountLabel: "R$ 30,00", needsList: true },
        })}
      />,
    );

    const link = within(screen.getByRole("status")).getByRole("link", {
      name: "Ver sem categoria",
    });
    expect(link.getAttribute("href")).toBe("/transacoes?mes=2026-01&categoria=sem");
  });

  it("shows no notice when everything has a category", () => {
    render(<Overview {...buildProps()} />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows what is scheduled for the rest of the month apart from the totals", () => {
    render(
      <Overview
        {...buildProps({
          scheduled: {
            count: 3,
            outgoingLabel: "R$ 300,00",
            incomingLabel: "R$ 50,00",
            otherCurrenciesScheduled: false,
          },
        })}
      />,
    );

    expect(
      screen.getByText(
        "3 transações agendadas até o fim do mês (R$ 300,00 de saída e R$ 50,00 de entrada). Elas ainda não entram nestes números.",
      ),
    ).not.toBeNull();
  });
});

describe("OverviewSummary tiles", () => {
  it("goes to four columns by the width of its own box, not the screen's", () => {
    render(<Overview {...buildProps()} />);

    const grid = screen.getByTestId("overview-tiles");
    expect(grid.parentElement?.classList).toContain("@container");
    expect(grid.className).not.toMatch(/\bmd:grid-cols/);
    expect(grid.className).toContain("@[44rem]:grid-cols-4");
  });
});

describe("OverviewSummary chart and scheduled edge cases", () => {
  const point = (month: "2026-08" | "2026-09" | "2026-10", monthLabel: string) => ({
    month,
    shortLabel: monthLabel.slice(0, 3),
    monthLabel,
    incomeCentavos: 100,
    spendingCentavos: 50,
    incomeAmountLabel: "R$ 1,00",
    spendingAmountLabel: "R$ 0,50",
    incomeCompactLabel: "1",
    spendingCompactLabel: "0,5",
  });

  it("goes back to the viewed month's values when the month changes", () => {
    const august = point("2026-08", "agosto de 2026");
    const september = point("2026-09", "setembro de 2026");
    const october = point("2026-10", "outubro de 2026");
    const { rerender } = render(
      <OverviewSummary {...buildProps({ series: [august, september] })} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^agosto de 2026:/ }));

    rerender(
      <OverviewSummary
        {...buildProps({ month: "2026-10", series: [august, september, october] })}
      />,
    );

    expect(screen.getByTestId("chart-readout").textContent).toContain("outubro de 2026");
  });

  it("says nothing in parentheses when what is scheduled adds up to nothing", () => {
    render(
      <Overview
        {...buildProps({
          scheduled: {
            count: 1,
            outgoingLabel: null,
            incomingLabel: null,
            otherCurrenciesScheduled: false,
          },
        })}
      />,
    );

    expect(
      screen.getByText(
        "1 transação agendada até o fim do mês. Ela ainda não entra nestes números.",
      ),
    ).not.toBeNull();
  });

  it("says the count is of reais when a foreign-currency row is scheduled too", () => {
    render(
      <Overview
        {...buildProps({
          scheduled: {
            count: 2,
            outgoingLabel: "R$ 300,00",
            incomingLabel: null,
            otherCurrenciesScheduled: true,
          },
        })}
      />,
    );

    expect(
      screen.getByText(
        "2 transações em reais agendadas até o fim do mês (R$ 300,00 de saída). Elas ainda não entram nestes números.",
      ),
    ).not.toBeNull();
  });

  it("names the currency for a single scheduled transaction in reais", () => {
    render(
      <Overview
        {...buildProps({
          scheduled: {
            count: 1,
            outgoingLabel: null,
            incomingLabel: null,
            otherCurrenciesScheduled: true,
          },
        })}
      />,
    );

    expect(
      screen.getByText(
        "1 transação em reais agendada até o fim do mês. Ela ainda não entra nestes números.",
      ),
    ).not.toBeNull();
  });
});
