// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const addMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ addConnectionAction: addMock }));

import { AddConnectionDialog } from "./add-connection-dialog";

afterEach(() => {
  cleanup();
  addMock.mockReset();
});

const ITEM_ID = "11111111-2222-4333-8444-555555555555";

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: t.connections.addAction }));
  await screen.findByRole("dialog");
}

function itemId() {
  return screen.getByLabelText<HTMLInputElement>(t.connections.addDialog.itemIdLabel);
}

function bankName() {
  return screen.getByLabelText<HTMLInputElement>(t.form.institutionNameLabel);
}

function consent() {
  return screen.getByRole("checkbox");
}

async function fillAndFail() {
  addMock.mockResolvedValue({ status: "error", message: "Não deu." });
  await openDialog();
  fireEvent.change(itemId(), { target: { value: ITEM_ID } });
  fireEvent.change(bankName(), { target: { value: "Banco Exemplo" } });
  fireEvent.click(consent());
  fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));
  await screen.findByRole("alert");
}

describe("AddConnectionDialog", () => {
  it("sends the optional bank name as institutionName", async () => {
    render(<AddConnectionDialog />);

    fireEvent.click(screen.getByRole("button", { name: t.connections.addAction }));

    const input = await screen.findByLabelText(t.form.institutionNameLabel);
    expect(input.getAttribute("name")).toBe("institutionName");
    expect(input.hasAttribute("required")).toBe(false);
  });

  it("keeps the Item ID, bank name and consent after an error", async () => {
    render(<AddConnectionDialog />);
    await fillAndFail();

    expect(itemId().value).toBe(ITEM_ID);
    expect(bankName().value).toBe("Banco Exemplo");
    expect(consent().getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));
    await waitFor(() => {
      expect(addMock).toHaveBeenCalledTimes(2);
    });
    const sent = addMock.mock.calls[1]?.[1] as FormData;
    expect(sent.get("providerItemId")).toBe(ITEM_ID);
    expect(sent.get("institutionName")).toBe("Banco Exemplo");
    expect(sent.get("accepted")).toBe("on");
  });

  it("discards what was typed and the last error when closed", async () => {
    render(<AddConnectionDialog />);
    await fillAndFail();

    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await openDialog();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(itemId().value).toBe("");
    expect(bankName().value).toBe("");
    expect(consent().getAttribute("aria-checked")).toBe("false");
  });

  it("closes once the connection is added", async () => {
    addMock.mockResolvedValue({ status: "success", message: "Conexão adicionada." });
    render(<AddConnectionDialog />);
    await openDialog();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    fireEvent.click(consent());

    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
