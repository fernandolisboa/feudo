// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { interpolate } from "@/lib/interpolate";

vi.mock("../actions", () => ({
  addSubcategoryAction: vi.fn(),
  changeSubcategoryKindAction: vi.fn(),
  removeRuleAction: vi.fn(),
  dismissFixedSuggestionAction: vi.fn(),
}));

import type { RuleRow } from "../categories-page-props";
import { t } from "../strings";
import { CategoriesView } from "./categories-view";

afterEach(() => {
  cleanup();
});

function rule(overrides: Partial<RuleRow>): RuleRow {
  return {
    id: "rule-1",
    pattern: "PIX JOAO SILVA",
    amountLabel: null,
    appliesTo: t.categoriesPage.ruleTable.debit,
    target: "Moradia · Aluguel",
    isGeneric: false,
    ...overrides,
  };
}

describe("CategoriesView rules", () => {
  it("shows the amount a rule is bound to next to its text, and names it in the remove action", () => {
    render(
      <CategoriesView
        householdId="household-1"
        categories={[]}
        suggestions={[]}
        rules={[rule({ id: "bound", amountLabel: "R$ 1.500,00" }), rule({ id: "any" })]}
      />,
    );

    expect(screen.getByText("PIX JOAO SILVA · R$ 1.500,00")).toBeTruthy();
    expect(screen.getByText("PIX JOAO SILVA")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: interpolate(
          t.categoriesPage.removeRuleFor,
          "{pattern}",
          "PIX JOAO SILVA · R$ 1.500,00",
        ),
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: interpolate(t.categoriesPage.removeRuleFor, "{pattern}", "PIX JOAO SILVA"),
      }),
    ).toBeTruthy();
  });

  it("marks a rule too broad to be applied, and only that one", () => {
    render(
      <CategoriesView
        householdId="household-1"
        categories={[]}
        suggestions={[]}
        rules={[
          rule({ id: "broad", pattern: "PIX ENVIADO", isGeneric: true }),
          rule({ id: "fine" }),
        ]}
      />,
    );

    expect(screen.getAllByText(t.categoriesPage.ruleTable.tooBroad)).toHaveLength(1);
  });
});

describe("CategoriesView fixed-cost suggestions", () => {
  it("keeps a suggestion's two buttons side by side however long its text is", () => {
    render(
      <CategoriesView
        householdId="h1"
        categories={[]}
        rules={[]}
        suggestions={[
          {
            subcategoryValue: "system:transport.fuel",
            subcategoryLabel: "Combustível",
            description: "POSTO IPIRANGA COMBUSTIVEL",
          },
        ]}
      />,
    );

    const buttons = screen
      .getByRole("button", {
        name: interpolate(t.categoriesPage.suggestions.actionFor, "{subcategory}", "Combustível"),
      })
      .closest("li")?.lastElementChild;
    expect(buttons?.classList).toContain("sm:shrink-0");
    expect(buttons?.classList).toContain("sm:flex-nowrap");
    expect(buttons?.classList).toContain("sm:[&_form>span]:w-0");
    expect(buttons?.classList).toContain("sm:[&_form>span]:min-w-full");
  });

  it("offers to mark as fixed or to say it is not, naming the subcategory in both", () => {
    render(
      <CategoriesView
        householdId="household-1"
        categories={[]}
        rules={[]}
        suggestions={[
          {
            subcategoryValue: "product:food.groceries",
            subcategoryLabel: "Mercado",
            description: "SUPERMERCADO EXEMPLO",
          },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: "Marcar Mercado como fixo" })).toBeTruthy();
    const dismiss = screen.getByRole("button", { name: "Não é custo fixo: Mercado" });
    expect(dismiss.textContent).toBe("Não é custo fixo");
    const form = dismiss.closest("form");
    if (!form) throw new Error("form missing");
    expect(new FormData(form).get("subcategory")).toBe("product:food.groceries");
    expect(new FormData(form).get("householdId")).toBe("household-1");
    const mark = screen.getByRole("button", { name: "Marcar Mercado como fixo" }).closest("form");
    if (!mark) throw new Error("form missing");
    expect(new FormData(mark).get("householdId")).toBe("household-1");
    expect(form.closest("li")?.className).toContain("flex-col");
    expect(form.closest("li")?.className).toContain("sm:flex-row");
    expect(form.parentElement?.className).toContain("-ml-2.5");
    expect(form.parentElement?.className).toContain("sm:ml-0");
  });
});
