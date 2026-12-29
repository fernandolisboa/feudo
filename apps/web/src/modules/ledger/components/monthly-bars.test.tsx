// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { MonthlyBarPointView } from "../overview-page-props";
import { MonthlyBars } from "./monthly-bars";

function point(overrides: Partial<MonthlyBarPointView>): MonthlyBarPointView {
  return {
    month: "2026-09",
    shortLabel: "set",
    monthLabel: "setembro de 2026",
    incomeCentavos: 850000,
    spendingCentavos: 119280,
    incomeAmountLabel: "R$ 8.500,00",
    spendingAmountLabel: "R$ 1.192,80",
    incomeCompactLabel: "8,5 mil",
    spendingCompactLabel: "1,2 mil",
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("MonthlyBars", () => {
  it("names the series it summarizes in the chart's accessible name", () => {
    render(
      <MonthlyBars
        points={[
          point({ month: "2026-08", shortLabel: "ago", monthLabel: "agosto de 2026" }),
          point({ month: "2026-09", shortLabel: "set", monthLabel: "setembro de 2026" }),
        ]}
      />,
    );

    expect(
      screen.getByRole("img", { name: "Renda e gastos de agosto de 2026 a setembro de 2026" }),
    ).not.toBeNull();
  });

  it("shows a direct compact value label only for the last month", () => {
    render(
      <MonthlyBars
        points={[
          point({
            month: "2026-08",
            shortLabel: "ago",
            monthLabel: "agosto de 2026",
            incomeCompactLabel: "7 mil",
            spendingCompactLabel: "900",
          }),
          point({
            month: "2026-09",
            shortLabel: "set",
            monthLabel: "setembro de 2026",
            incomeCompactLabel: "8,5 mil",
            spendingCompactLabel: "1,2 mil",
          }),
        ]}
      />,
    );

    expect(screen.getByText("8,5 mil")).not.toBeNull();
    expect(screen.getByText("1,2 mil")).not.toBeNull();
    expect(screen.queryByText("7 mil")).toBeNull();
    expect(screen.queryByText("900")).toBeNull();
  });

  it("carries every point's full amounts in a visually hidden table", () => {
    render(<MonthlyBars points={[point({ month: "2026-09", monthLabel: "setembro de 2026" })]} />);

    const table = screen.getByRole("table", { hidden: true });
    // A table ignores the 1px width of sr-only and widens the page, so the wrapper carries it.
    expect(table.parentElement?.className).toContain("sr-only");
    expect(table.className).not.toContain("sr-only");
    expect(table.textContent).toContain("R$ 8.500,00");
    expect(table.textContent).toContain("R$ 1.192,80");
  });

  it("shows a short, undotted month label on the axis", () => {
    render(<MonthlyBars points={[point({ shortLabel: "ago" })]} />);

    expect(screen.getByText("ago")).not.toBeNull();
  });

  it("names a single month once and keeps the bars at the six-month scale", () => {
    render(<MonthlyBars points={[point({})]} />);

    const chart = screen.getByRole("img", { name: "Renda e gastos de setembro de 2026" });
    const slot = chart.querySelector("svg");
    expect(Number.parseFloat(slot?.getAttribute("width") ?? "")).toBeCloseTo(100 / 6);
  });

  it("draws without a scaling viewBox, so text keeps its real size at any width", () => {
    render(<MonthlyBars points={[point({})]} />);

    const chart = screen.getByRole("img", { name: "Renda e gastos de setembro de 2026" });
    expect(chart.getAttribute("viewBox")).toBeNull();
    expect(chart.getAttribute("width")).toBe("100%");
  });

  it("never lands the last month's two labels on each other, even with equal values", () => {
    render(
      <MonthlyBars
        points={[
          point({
            incomeCentavos: 500000,
            spendingCentavos: 500000,
            incomeCompactLabel: "5 mil",
            spendingCompactLabel: "5,0 mil",
          }),
        ]}
      />,
    );

    const incomeY = Number(screen.getByText("5 mil").getAttribute("y"));
    const spendingY = Number(screen.getByText("5,0 mil").getAttribute("y"));
    expect(Math.abs(incomeY - spendingY)).toBeGreaterThanOrEqual(15);
  });
});

describe("MonthlyBars with a single month", () => {
  it("grows its labels rightwards from the left edge, where the only bars are", () => {
    render(<MonthlyBars points={[point({ incomeCompactLabel: "123,5 mil" })]} />);

    const label = screen.getByText("123,5 mil");
    expect(label.getAttribute("text-anchor")).toBe("start");
    expect(label.getAttribute("x")).toBe("0");
  });
});

describe("MonthlyBars month values", () => {
  const points = [
    point({
      month: "2026-08",
      shortLabel: "ago",
      monthLabel: "agosto de 2026",
      incomeAmountLabel: "R$ 7.000,00",
      spendingAmountLabel: "R$ 900,00",
    }),
    point({}),
  ];

  function readout() {
    return screen.getByTestId("chart-readout").textContent;
  }

  it("shows the last month's values until another one is picked", () => {
    render(<MonthlyBars points={points} />);

    expect(readout()).toContain("setembro de 2026");
    expect(readout()).toContain("R$ 8.500,00");
    expect(readout()).toContain("R$ 1.192,80");
  });

  it.each([
    ["hover", fireEvent.mouseEnter],
    ["keyboard focus", fireEvent.focus],
    ["tap", fireEvent.click],
  ])("shows a previous month's values on %s", (_, pick) => {
    render(<MonthlyBars points={points} />);

    pick(
      screen.getByRole("button", {
        name: "agosto de 2026: renda R$ 7.000,00, gastos R$ 900,00",
      }),
    );

    expect(readout()).toContain("agosto de 2026");
    expect(readout()).toContain("R$ 7.000,00");
    expect(readout()).toContain("R$ 900,00");
  });
});
