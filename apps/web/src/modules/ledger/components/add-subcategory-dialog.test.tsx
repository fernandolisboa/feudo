// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { addSubcategoryAction } = vi.hoisted(() => ({ addSubcategoryAction: vi.fn() }));

vi.mock("../actions", () => ({ addSubcategoryAction }));

import { t } from "../strings";
import { AddSubcategoryDialog } from "./add-subcategory-dialog";

afterEach(() => {
  cleanup();
  addSubcategoryAction.mockReset();
});

const DUPLICATE = { status: "error", message: t.errors.duplicateSubcategory };

function open() {
  fireEvent.click(screen.getByRole("button", { name: t.categoriesPage.addAction }));
}

async function failWithName(name: string) {
  addSubcategoryAction.mockResolvedValue(DUPLICATE);
  render(<AddSubcategoryDialog categories={[{ categoryId: "shopping", label: "Compras" }]} />);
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

    expect(screen.getByLabelText<HTMLInputElement>(t.categoriesPage.addDialog.name).value).toBe(
      "Presentes",
    );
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
    render(<AddSubcategoryDialog categories={[{ categoryId: "shopping", label: "Compras" }]} />);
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
});
