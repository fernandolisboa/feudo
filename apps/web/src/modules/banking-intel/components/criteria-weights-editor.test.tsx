// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateComparisonSettingsActionMock = vi.hoisted(() => vi.fn());
const resetCriteriaWeightsActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({
  updateComparisonSettingsAction: updateComparisonSettingsActionMock,
  resetCriteriaWeightsAction: resetCriteriaWeightsActionMock,
}));

import type { ComparisonOptionsView, CriterionWeightView } from "../page-props";
import { t } from "../strings";
import { CriteriaWeightsEditor } from "./criteria-weights-editor";

function weights(feesLevel: 0 | 1 | 2 | 3 | 4 | 5): CriterionWeightView[] {
  const zero = { level: 0 as const, levelLabel: "Não conta", share: 0 };
  return [
    { criterion: "cardBenefits", label: "Benefícios do cartão", help: "", ...zero },
    { criterion: "investmentAccess", label: "Acesso a investimentos", help: "", ...zero },
    { criterion: "appQuality", label: "Qualidade do app", help: "", ...zero },
    { criterion: "security", label: "Segurança", help: "", ...zero },
    {
      criterion: "fees",
      label: "Tarifas",
      help: "custo",
      level: feesLevel,
      levelLabel: feesLevel > 0 ? "Muito alto" : "Não conta",
      share: 0,
    },
    {
      criterion: "lockIn",
      label: "Facilidade de sair",
      help: "sair",
      level: 1,
      levelLabel: "Muito baixo",
      share: 0,
    },
    { criterion: "publicReviews", label: "Avaliações de clientes", help: "", ...zero },
  ] as CriterionWeightView[];
}

function firstSlider(): HTMLElement {
  const [slider] = screen.getAllByRole("slider", { hidden: true });
  if (!slider) throw new Error("expected at least one slider");
  return slider;
}

const OPTIONS: ComparisonOptionsView = { candidateCount: 3, proConMinDifference: 10 };

beforeEach(() => {
  updateComparisonSettingsActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.saved });
  resetCriteriaWeightsActionMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CriteriaWeightsEditor", () => {
  it("follows new props after a rerender, instead of freezing at what it first mounted with", () => {
    const { rerender } = render(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(4)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );

    expect(screen.getByText("80% da nota")).not.toBeNull();

    rerender(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(2)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );

    expect(screen.queryByText("80% da nota")).toBeNull();
    expect(screen.getByText("67% da nota")).not.toBeNull();
  });

  it("reverts to the server's values after a rejected save, and the next save posts only weights and the two comparison options, never the account-type filter", async () => {
    updateComparisonSettingsActionMock.mockResolvedValueOnce({
      status: "error",
      message: t.errors.failed,
    });
    render(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(5)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );

    fireEvent.change(firstSlider(), { target: { value: "4" } });

    await screen.findByText(t.errors.failed);

    updateComparisonSettingsActionMock.mockResolvedValueOnce({
      status: "success",
      message: t.saved,
    });
    fireEvent.change(firstSlider(), { target: { value: "5" } });

    await waitFor(() => {
      expect(updateComparisonSettingsActionMock).toHaveBeenCalledTimes(2);
    });
    const postedForm = updateComparisonSettingsActionMock.mock.calls[1]?.[1] as FormData;
    expect(postedForm.get("householdId")).toBe("h-1");
    expect(postedForm.get("candidateCount")).toBe("5");
    expect(postedForm.get("fees")).toBe("5");
    expect(postedForm.get("lockIn")).toBe("1");
    expect(postedForm.get("proConMinDifference")).toBe("10");
    expect(postedForm.get("jointBanking")).toBeNull();
    expect(postedForm.get("jointOnly")).toBeNull();
    expect(postedForm.get("jointInvestment")).toBeNull();
    expect(postedForm.get("mei")).toBeNull();
  });

  it("names both sliders for a screen reader", () => {
    render(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(4)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );

    // getByRole computes no name for a thumb jsdom cannot lay out.
    for (const name of [t.options.candidateCount, t.options.proConMinDifference]) {
      expect(screen.getByLabelText(name).getAttribute("type")).toBe("range");
    }
  });

  it("renders no inline script, which the CSP would block", () => {
    const html = renderToString(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(4)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );

    expect(html).not.toContain("<script");
  });

  it("gives keyboard focus back once a save that disabled the control ends", async () => {
    let finish: (value: unknown) => void = () => undefined;
    updateComparisonSettingsActionMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <CriteriaWeightsEditor
        householdId="h-1"
        weights={weights(4)}
        options={OPTIONS}
        weightsAreCustom
      />,
    );
    const slider = firstSlider();
    fireEvent.focus(slider);
    slider.focus();

    fireEvent.change(slider, { target: { value: "4" } });
    // jsdom keeps focus on a disabled control; a browser drops it to the body.
    slider.blur();
    finish({ status: "success", message: t.saved });

    await waitFor(() => {
      expect(document.activeElement).toBe(slider);
    });
  });
});

describe("CriteriaWeightsEditor back to defaults", () => {
  const editor = (custom: boolean) => (
    <CriteriaWeightsEditor
      householdId="h-1"
      weights={weights(custom ? 4 : 2)}
      options={OPTIONS}
      weightsAreCustom={custom}
    />
  );

  it("moves focus to the confirmation when the new props arrive after the action", async () => {
    resetCriteriaWeightsActionMock.mockResolvedValue({ status: "success", message: t.resetDone });
    const { rerender } = render(editor(true));

    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));
    const status = await screen.findByRole("status");
    rerender(editor(false));

    expect(status.textContent).toBe(t.resetDone);
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("moves focus to the confirmation when the new props arrive first", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    resetCriteriaWeightsActionMock.mockReturnValue(new Promise((done) => (resolve = done)));
    const { rerender } = render(editor(true));

    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));
    rerender(editor(false));
    resolve({ status: "success", message: t.resetDone });

    const status = await screen.findByRole("status");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
  });

  it("drops the confirmation on the next change", async () => {
    resetCriteriaWeightsActionMock.mockResolvedValue({ status: "success", message: t.resetDone });
    const { rerender } = render(editor(true));
    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));
    await screen.findByRole("status");
    rerender(editor(false));

    fireEvent.change(firstSlider(), { target: { value: "4" } });

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows no confirmation when the reset fails", async () => {
    resetCriteriaWeightsActionMock.mockResolvedValue({ status: "error", message: t.errors.failed });
    render(editor(true));

    fireEvent.click(screen.getByRole("button", { name: t.weights.reset }));
    await screen.findByRole("alert");

    expect(screen.queryByRole("status")).toBeNull();
  });
});
