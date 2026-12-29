// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { addSubcategoryAction } = vi.hoisted(() => ({ addSubcategoryAction: vi.fn() }));

vi.mock("../actions", () => ({ addSubcategoryAction }));

import { t } from "../strings";
import { AddSubcategoryDialog } from "./add-subcategory-dialog";

afterEach(() => {
  cleanup();
  addSubcategoryAction.mockReset();
});

const PROPS = {
  householdId: "household-1",
  categories: [{ categoryId: "shopping" as const, label: "Compras" }],
};

const DUPLICATE = { status: "error", message: t.errors.duplicateSubcategory };

function open() {
  fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addAction }));
}

async function failWithName(name: string) {
  addSubcategoryAction.mockResolvedValue(DUPLICATE);
  render(<AddSubcategoryDialog {...PROPS} />);
  open();
  await screen.findByRole("dialog");
  fireEvent.change(screen.getByLabelText(t.categoriesPage.addDialog.name), {
    target: { value: name },
  });
  fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addDialog.submit }));
  await screen.findByRole("alert");
}

describe("AddSubcategoryDialog", () => {
  it("keeps the typed name after an error, and sends it again", async () => {
    await failWithName("Presentes");
    const submit = screen.getByRole<HTMLButtonElement>("button", {
      name: t.categoriesPage.addDialog.submit,
    });
    expect(screen.getByLabelText<HTMLInputElement>(t.categoriesPage.addDialog.name).value).toBe(
      "Presentes",
    );
    await waitFor(() => {
      expect(submit.disabled).toBe(false);
    });

    fireEvent.click(submit);

    await waitFor(() => {
      expect(addSubcategoryAction).toHaveBeenCalledTimes(2);
    });
    const data: unknown = addSubcategoryAction.mock.calls[1]?.[1];
    if (!(data instanceof FormData)) throw new Error("no form data");
    expect(Object.fromEntries(data)).toEqual({
      name: "Presentes",
      categoryId: "shopping",
      kind: "variable",
      householdId: "household-1",
    });
  });

  it("reopens clean after an error", async () => {
    await failWithName("Presentes");

    fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addDialog.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    open();
    await screen.findByRole("dialog");

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>(t.categoriesPage.addDialog.name).value).toBe("");
  });

  it("closes once the subcategory is created", async () => {
    addSubcategoryAction.mockResolvedValue({ status: "success", message: "ok" });
    render(<AddSubcategoryDialog {...PROPS} />);
    open();
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(t.categoriesPage.addDialog.name), {
      target: { value: "Presentes" },
    });

    fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addDialog.submit }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("stays open while creating, and shows the error", async () => {
    let finish: (state: unknown) => void = () => undefined;
    addSubcategoryAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AddSubcategoryDialog {...PROPS} />);
    open();
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(t.categoriesPage.addDialog.name), {
      target: { value: "Presentes" },
    });
    fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addDialog.submit }));
    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.categoriesPage.addDialog.cancel,
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
    if (!backdrop) throw new Error("backdrop missing");
    fireEvent.pointerDown(backdrop, { pointerType: "mouse" });
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    fireEvent.click(cancel);
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish(DUPLICATE);
      return Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toBe(t.errors.duplicateSubcategory);
  });
});
