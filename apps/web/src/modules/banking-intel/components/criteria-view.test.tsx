// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateComparisonSettingsActionMock = vi.hoisted(() => vi.fn());
const resetCriteriaWeightsActionMock = vi.hoisted(() => vi.fn());
const updateAccountTypeFilterActionMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../actions", () => ({
  updateComparisonSettingsAction: updateComparisonSettingsActionMock,
  resetCriteriaWeightsAction: resetCriteriaWeightsActionMock,
  updateAccountTypeFilterAction: updateAccountTypeFilterActionMock,
}));

import type { CriteriaPageProps, CriterionWeightView } from "../page-props";
import { t } from "../strings";
import { CriteriaView } from "./criteria-view";

const WEIGHTS: CriterionWeightView[] = [
  {
    criterion: "cardBenefits",
    label: "Benefícios do cartão",
    help: "pontos",
    level: 2,
    levelLabel: "Baixo",
    share: 7,
  },
  {
    criterion: "investmentAccess",
    label: "Acesso a investimentos",
    help: "Tesouro",
    level: 3,
    levelLabel: "Médio",
    share: 10,
  },
  {
    criterion: "appQuality",
    label: "Qualidade do app",
    help: "lojas",
    level: 3,
    levelLabel: "Médio",
    share: 10,
  },
  {
    criterion: "security",
    label: "Segurança",
    help: "proteção",
    level: 4,
    levelLabel: "Alto",
    share: 13,
  },
  {
    criterion: "fees",
    label: "Tarifas",
    help: "custo",
    level: 5,
    levelLabel: "Muito alto",
    share: 17,
  },
  {
    criterion: "lockIn",
    label: "Facilidade de sair",
    help: "sair",
    level: 4,
    levelLabel: "Alto",
    share: 13,
  },
  {
    criterion: "publicReviews",
    label: "Avaliações de clientes",
    help: "Reclame Aqui",
    level: 4,
    levelLabel: "Alto",
    share: 13,
  },
];

const HEADLINE = "Nubank é o banco com conta conjunta que mais combina com os pesos da casa.";

function buildProps(overrides: Partial<CriteriaPageProps> = {}): CriteriaPageProps {
  return {
    householdId: "h-1",
    headline: HEADLINE,
    canManage: true,
    weightsAreCustom: false,
    weights: WEIGHTS,
    options: { candidateCount: 3, proConMinDifference: 10 },
    accountTypeFilter: { jointInvestment: "optional", mei: "optional" },
    accountTypeFilterSummary: "6 dos 13 bancos avaliados têm conta conjunta.",
    ...overrides,
  };
}

beforeEach(() => {
  updateComparisonSettingsActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.saved });
  resetCriteriaWeightsActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.resetDone });
  updateAccountTypeFilterActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.saved });
});

afterEach(() => {
  cleanup();
});

describe("CriteriaView", () => {
  it("states what the weights produce, then account types, weights and the method", () => {
    render(<CriteriaView {...buildProps()} />);

    expect(screen.getByRole("heading", { level: 1, name: HEADLINE })).not.toBeNull();
    expect(screen.getByText("6 dos 13 bancos avaliados têm conta conjunta.")).not.toBeNull();
    const sections = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(sections.slice(0, 2)).toEqual([t.accountTypes.panelTitle, t.weights.title]);
    expect(screen.getByText(t.method)).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows the weights and the filter read-only to a member who cannot manage the household", () => {
    render(<CriteriaView {...buildProps({ canManage: false })} />);

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Muito alto")).not.toBeNull();
    expect(screen.getByText("17% da nota")).not.toBeNull();
    expect(screen.getByText(t.weights.readOnly)).not.toBeNull();
    expect(screen.getByText(t.accountTypes.readOnly)).not.toBeNull();
  });

  it("gives an owner or admin one level control per criterion, plus the comparison settings sliders", () => {
    render(<CriteriaView {...buildProps()} />);

    expect(screen.getAllByRole("combobox")).toHaveLength(WEIGHTS.length);
    expect(screen.getByRole("combobox", { name: "Tarifas" })).not.toBeNull();
    expect(screen.getByText(t.weights.defaults)).not.toBeNull();
    expect(screen.queryByRole("button", { name: t.weights.reset })).toBeNull();
    expect(screen.getByText(t.options.title)).not.toBeNull();
    expect(screen.getAllByRole("slider", { hidden: true }).length).toBeGreaterThanOrEqual(2);
  });

  it("resets custom weights to the product defaults", async () => {
    render(<CriteriaView {...buildProps({ weightsAreCustom: true })} />);

    expect(screen.getByText(t.weights.custom)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));

    await waitFor(() => {
      expect(resetCriteriaWeightsActionMock).toHaveBeenCalledExactlyOnceWith("h-1");
    });
  });

  it("shows the server's refusal next to the weights", async () => {
    resetCriteriaWeightsActionMock.mockResolvedValue({ status: "error", message: t.errors.failed });
    render(<CriteriaView {...buildProps({ weightsAreCustom: true })} />);

    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));

    expect((await screen.findByRole("alert")).textContent).toBe(t.errors.failed);
  });
});
