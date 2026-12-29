// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { transactionsRouteParams } from "../href";
import { t } from "../strings";
import { transactionsRouteFixture as route } from "../test/transactions-route";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { TransactionsFilterBar } from "./transactions-filter-bar";

const accounts = [{ id: "acc-1", name: "Conta corrente", institutionName: "Banco Fixture" }];
const TODAY_ISO = "2026-10-17";

afterEach(() => {
  cleanup();
});

describe("TransactionsFilterBar", () => {
  it("renders exactly the hidden inputs transactionsRouteParams would produce for the same filters, minus busca and pagina", () => {
    const { container } = render(
      <TransactionsFilterBar
        route={route({
          accountId: "acc-1",
          category: "housing",
          kind: "fixed",
          search: "condominio",
        })}
        accounts={accounts}
        categoryFilterOptions={[{ id: "housing", label: t.categories.housing }]}
        todayIso={TODAY_ISO}
      />,
    );

    const forms = container.querySelectorAll("form");
    const searchForm = forms[0];
    expect(searchForm?.getAttribute("action")).toBe("/transacoes");
    const hiddenInputs = [...(searchForm?.querySelectorAll('input[type="hidden"]') ?? [])].map(
      (input) => [input.getAttribute("name"), input.getAttribute("value")],
    );
    const expected = transactionsRouteParams({
      month: "2026-09",
      range: null,
      accountId: "acc-1",
      page: 1,
      uncategorizedOnly: false,
      category: "housing",
      kind: "fixed",
      search: null,
      pageSize: 20,
    }).filter(([name]) => name !== "busca" && name !== "pagina");
    expect(hiddenInputs).toEqual(expected);
    expect(hiddenInputs).toEqual([
      ["mes", "2026-09"],
      ["conta", "acc-1"],
      ["categoria", "housing"],
      ["tipo", "fixed"],
    ]);
    expect(screen.getByLabelText(t.search.label).getAttribute("value")).toBe("condominio");
  });

  it("shows no clear-filters link when nothing is filtered", () => {
    render(
      <TransactionsFilterBar
        route={route()}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );

    expect(screen.queryByRole("link", { name: t.filters.clear })).toBeNull();
  });

  it("shows a clear-filters link once any filter is active", () => {
    render(
      <TransactionsFilterBar
        route={route({ search: "mercado" })}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );

    const link = screen.getByRole("link", { name: t.filters.clear });
    expect(link.getAttribute("href")).toBe("/transacoes?mes=2026-09");
  });

  it("shows a clear-filters link once a range is active, and it drops the range", () => {
    render(
      <TransactionsFilterBar
        route={route({ range: { from: "2026-07-06", to: "2026-10-17" } })}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );

    const link = screen.getByRole("link", { name: t.filters.clear });
    expect(link.getAttribute("href")).toBe("/transacoes?mes=2026-09");
  });

  it("renders the period form with De/Até inputs prefilled from the active range", () => {
    render(
      <TransactionsFilterBar
        route={route({ range: { from: "2026-07-06", to: "2026-10-17" } })}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );

    const from = screen.getByLabelText(t.period.from);
    const to = screen.getByLabelText(t.period.to);
    expect(from.getAttribute("value")).toBe("2026-07-06");
    expect(to.getAttribute("value")).toBe("2026-10-17");
    expect(from.getAttribute("max")).toBe(TODAY_ISO);
    expect(to.getAttribute("max")).toBe(TODAY_ISO);
    expect(screen.getByRole("button", { name: t.period.apply })).not.toBeNull();
  });

  it("carries mes and the other active filters as hidden inputs on the period form, but never pagina", () => {
    const { container } = render(
      <TransactionsFilterBar
        route={route({
          accountId: "acc-1",
          category: "housing",
          kind: "fixed",
          search: "condominio",
        })}
        accounts={accounts}
        categoryFilterOptions={[{ id: "housing", label: t.categories.housing }]}
        todayIso={TODAY_ISO}
      />,
    );

    const forms = container.querySelectorAll("form");
    const periodForm = forms[forms.length - 1];
    const hiddenInputs = [...(periodForm?.querySelectorAll('input[type="hidden"]') ?? [])].map(
      (input) => [input.getAttribute("name"), input.getAttribute("value")],
    );
    expect(hiddenInputs).toEqual([
      ["mes", "2026-09"],
      ["conta", "acc-1"],
      ["categoria", "housing"],
      ["tipo", "fixed"],
      ["busca", "condominio"],
    ]);
  });

  it("marks the De input required, so a half-filled period submit cannot drop it silently", () => {
    render(
      <TransactionsFilterBar
        route={route()}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );

    const from = screen.getByLabelText(t.period.from);
    expect(from.getAttribute("required")).not.toBeNull();
  });
});

describe("TransactionsFilterBar under 768px", () => {
  function renderBar(overrides: Parameters<typeof route>[0] = {}) {
    render(
      <TransactionsFilterBar
        route={route(overrides)}
        accounts={accounts}
        categoryFilterOptions={[{ id: "housing", label: t.categories.housing }]}
        todayIso={TODAY_ISO}
      />,
    );
  }

  function panelOf(element: HTMLElement) {
    return element.closest('[data-slot="collapsible-content"]');
  }

  it("keeps search outside and the other filters behind a closed Filtros button", () => {
    renderBar();

    const toggle = screen.getByRole("button", { name: "Filtros" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.className).toContain("md:hidden");
    expect(panelOf(screen.getByRole("searchbox"))).toBeNull();
    for (const filter of [
      screen.getByRole("combobox", { name: t.accountFilter.label }),
      screen.getByRole("combobox", { name: t.kindFilter.label }),
      screen.getByRole("combobox", { name: t.categoryFilter.label }),
      screen.getByRole("form", { name: t.period.label }),
    ]) {
      expect(panelOf(filter)?.className).toContain("max-md:data-closed:hidden");
    }
  });

  it("leaves them in the row from 768px up, open or not", () => {
    renderBar();

    const panel = panelOf(screen.getByRole("form", { name: t.period.label }));
    expect(panel?.className).toContain("md:contents");
    expect(panel?.hasAttribute("hidden")).toBe(false);
    expect(panel?.hasAttribute("data-closed")).toBe(true);
  });

  it("opens on the button", () => {
    renderBar();

    const toggle = screen.getByRole("button", { name: "Filtros" });
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(
      panelOf(screen.getByRole("form", { name: t.period.label }))?.hasAttribute("data-closed"),
    ).toBe(false);
  });

  it("counts the active filters on the button, search apart since it stays on screen", () => {
    renderBar({
      accountId: "acc-1",
      uncategorizedOnly: true,
      kind: "fixed",
      range: { from: "2026-07-06", to: "2026-10-17" },
      search: "mercado",
    });

    expect(screen.getByRole("button", { name: "Filtros (4)" })).not.toBeNull();
  });
});

// Measured at 360px: two date fields or two selects side by side cut their
// values, and the longer placeholder did not fit beside the Filtros button.
describe("TransactionsFilterBar fits a 360px phone", () => {
  function renderBar() {
    render(
      <TransactionsFilterBar
        route={route()}
        accounts={accounts}
        categoryFilterOptions={[]}
        todayIso={TODAY_ISO}
      />,
    );
  }

  it("gives each date field and each select its own line under 768px", () => {
    renderBar();

    const form = screen.getByRole("form", { name: t.period.label });
    expect(form.className.split(" ")).toContain("grid-cols-[auto_minmax(0,1fr)]");
    const kind = screen.getByRole("combobox", { name: t.kindFilter.label });
    const panel = kind.closest('[data-slot="collapsible-content"]');
    expect(panel?.querySelector('[class*="grid-cols-2"]')).toBeNull();
  });

  it("uses a placeholder short enough for the space beside the button", () => {
    renderBar();

    expect(screen.getByRole("searchbox").getAttribute("placeholder")).toBe("Buscar");
  });
});
