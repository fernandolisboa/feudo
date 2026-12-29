// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const renameMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ renameConnectionAction: renameMock }));

import { RenameConnectionDialog } from "./rename-connection-dialog";

afterEach(() => {
  cleanup();
  renameMock.mockReset();
});

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: t.connections.renameAction }));
  await screen.findByRole("dialog");
}

function name() {
  return screen.getByLabelText<HTMLInputElement>(t.connections.renameDialog.label);
}

async function typeAndFail() {
  renameMock.mockResolvedValue({ status: "error", message: "Não deu." });
  render(<RenameConnectionDialog connectionId="conn-1" institutionName="Banco Exemplo" />);
  await openDialog();
  fireEvent.change(name(), { target: { value: "Banco Novo" } });
  fireEvent.click(screen.getByRole("button", { name: t.connections.renameDialog.submit }));
  await screen.findByRole("alert");
}

describe("RenameConnectionDialog", () => {
  it("keeps the typed name after an error", async () => {
    await typeAndFail();

    expect(name().value).toBe("Banco Novo");
    fireEvent.click(screen.getByRole("button", { name: t.connections.renameDialog.submit }));
    await waitFor(() => {
      expect(renameMock).toHaveBeenCalledTimes(2);
    });
    expect((renameMock.mock.calls[1]?.[1] as FormData).get("institutionName")).toBe("Banco Novo");
  });

  it("discards the typed name and the last error when closed", async () => {
    await typeAndFail();

    fireEvent.click(screen.getByRole("button", { name: t.connections.renameDialog.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await openDialog();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(name().value).toBe("Banco Exemplo");
  });

  it("keeps the typed name when the request itself fails", async () => {
    renameMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<RenameConnectionDialog connectionId="conn-1" institutionName="Banco Exemplo" />);
    await openDialog();
    fireEvent.change(name(), { target: { value: "Banco Novo" } });

    fireEvent.click(screen.getByRole("button", { name: t.connections.renameDialog.submit }));

    expect((await screen.findByRole("alert")).textContent).toBe(t.errors.requestFailed);
    expect(name().value).toBe("Banco Novo");
  });
});
