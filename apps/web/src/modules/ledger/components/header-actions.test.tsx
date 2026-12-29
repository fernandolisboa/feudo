// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { transactionsRouteFixture } from "../test/transactions-route";
import { MonthSwitcher } from "./month-switcher";
import { SpreadsheetMenu } from "./spreadsheet-menu";

afterEach(() => {
  cleanup();
});

describe("Transações' header actions on a phone", () => {
  it("lets the month button shrink to its label, keeping its fixed width from 768px up", () => {
    render(
      <MonthSwitcher
        month="2026-09"
        monthLabel="setembro de 2026"
        latestMonth="2026-09"
        monthHref="/transacoes?mes=2026-09"
        previousHref={null}
        nextHref={null}
      />,
    );

    const month = screen.getByRole("button", { name: "Escolher mês, setembro de 2026" });
    expect(month.className).toContain("md:min-w-[12rem]");
    expect(month.className.split(" ")).not.toContain("min-w-[12rem]");
  });

  it("shows Exportar as a 44px icon, named for screen readers, so it fits beside the month", () => {
    render(<SpreadsheetMenu view={transactionsRouteFixture()} total={3} />);

    const trigger = screen.getByRole("button", { name: "Exportar 3 transações" });
    expect(trigger.className).toContain("max-md:min-w-11");
    expect(screen.getByText("Exportar").className).toContain("max-xl:sr-only");
  });
});

describe("Transações' month button on the narrowest phone", () => {
  it("trims its padding and truncates the label before it pushes Exportar to another line", () => {
    render(
      <MonthSwitcher
        month="2026-09"
        monthLabel="setembro de 2026"
        latestMonth="2026-09"
        monthHref="/transacoes?mes=2026-09"
        previousHref={null}
        nextHref={null}
      />,
    );

    const month = screen.getByRole("button", { name: "Escolher mês, setembro de 2026" });
    expect(month.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-0", "shrink", "max-md:px-1"]),
    );
    expect(screen.getByText("setembro de 2026").className).toContain("truncate");
  });
});
