// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ updateAnalysisStartAction: actionMock }));

import { AnalysisStartForm } from "./analysis-start-form";

afterEach(() => {
  cleanup();
  actionMock.mockReset();
});

function submittedEntries(): Record<string, string> {
  const formData = actionMock.mock.calls[0]?.[1] as FormData;
  return Object.fromEntries(
    [...formData.entries()].map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

describe("AnalysisStartForm", () => {
  it("says every transaction counts when there is no start, with nothing to clear", () => {
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart={null}
        todayIso="2026-05-01"
        canManage
        hasOwnStarts={false}
      />,
    );

    const input = screen.getByLabelText<HTMLInputElement>("Contar a partir de");
    expect(input.value).toBe("");
    expect(input.max).toBe("2026-05-01");
    expect(input.min).toBe("2000-01-01");
    expect(input.required).toBe(true);
    expect(screen.getByText("Todas as transações contam")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Contar tudo" })).toBeNull();
  });

  it("submits the chosen date", async () => {
    actionMock.mockResolvedValue({ status: "success", message: "ok" });
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart={null}
        todayIso="2026-05-01"
        canManage
        hasOwnStarts={false}
      />,
    );

    fireEvent.change(screen.getByLabelText("Contar a partir de"), {
      target: { value: "2026-03-10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(actionMock).toHaveBeenCalledOnce();
    });
    expect(submittedEntries()).toEqual({
      householdId: "h-1",
      intent: "set",
      analysisStart: "2026-03-10",
    });
  });

  it("clears the start with Contar tudo and shows the action's error", async () => {
    actionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart="2026-03-10"
        todayIso="2026-05-01"
        canManage
        hasOwnStarts={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Contar tudo" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Não deu.");
    expect(submittedEntries()).toEqual({ householdId: "h-1", intent: "clear" });
  });

  it("keeps the chosen date after an error, so saving again sends it", async () => {
    actionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart="2026-03-10"
        todayIso="2026-05-01"
        canManage
        hasOwnStarts={false}
      />,
    );
    const input = screen.getByLabelText<HTMLInputElement>("Contar a partir de");
    fireEvent.change(input, { target: { value: "2026-04-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByRole("alert");

    expect(input.value).toBe("2026-04-02");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(actionMock).toHaveBeenCalledTimes(2);
    });
    expect((actionMock.mock.calls[1]?.[1] as FormData).get("analysisStart")).toBe("2026-04-02");
  });

  it("announces a success and moves focus to the date after Contar tudo", async () => {
    actionMock.mockResolvedValue({ status: "success", message: "Salvo." });
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart="2026-03-10"
        todayIso="2026-05-01"
        canManage
        hasOwnStarts={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Contar tudo" }));

    expect(document.activeElement).toBe(screen.getByLabelText("Contar a partir de"));
    expect((await screen.findByRole("status")).textContent).toBe("Salvo.");
  });

  it("is read-only for a member", () => {
    render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart="2026-03-10"
        todayIso="2026-05-01"
        canManage={false}
        hasOwnStarts={false}
      />,
    );

    expect(screen.getByText("Contando a partir de 10/03/2026")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("speaks only for whoever follows the household once someone has a date of their own", () => {
    const { rerender } = render(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart={null}
        todayIso="2026-05-01"
        canManage
        hasOwnStarts
      />,
    );
    expect(screen.getByText("Quem segue a casa conta tudo")).not.toBeNull();

    rerender(
      <AnalysisStartForm
        householdId="h-1"
        analysisStart="2026-03-10"
        todayIso="2026-05-01"
        canManage={false}
        hasOwnStarts
      />,
    );
    expect(screen.getByText("Quem segue a casa conta a partir de 10/03/2026")).not.toBeNull();
  });
});
