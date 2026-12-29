// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { changeSubcategoryKindAction } = vi.hoisted(() => ({
  changeSubcategoryKindAction: vi.fn(),
}));

vi.mock("../actions", () => ({ changeSubcategoryKindAction }));

import { t } from "../strings";
import { KindSelect } from "./kind-select";

afterEach(() => {
  cleanup();
  changeSubcategoryKindAction.mockReset();
});

describe("KindSelect", () => {
  it("sends the screen's household, and shows a refusal with the stored kind still selected", async () => {
    changeSubcategoryKindAction.mockResolvedValue({ status: "error", message: "Casa trocada" });
    render(
      <KindSelect
        householdId="household-1"
        subcategoryValue="product:food.groceries"
        subcategoryLabel="Mercado"
        kind="variable"
      />,
    );
    const trigger = screen.getByRole("combobox");

    fireEvent.click(trigger);
    const option = await screen.findByRole("option", { name: t.kinds.fixed });
    fireEvent.pointerDown(option, { pointerType: "mouse" });
    fireEvent.click(option);

    await screen.findByText("Casa trocada");
    const data: unknown = changeSubcategoryKindAction.mock.calls[0]?.[1];
    if (!(data instanceof FormData)) throw new Error("no form data");
    expect(Object.fromEntries(data)).toEqual({
      householdId: "household-1",
      subcategory: "product:food.groceries",
      kind: "fixed",
    });
    await waitFor(() => {
      expect(trigger.textContent).toContain(t.kinds.variable);
    });
  });
});
