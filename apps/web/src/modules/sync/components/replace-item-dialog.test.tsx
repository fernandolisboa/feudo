// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const replaceMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ replaceConnectionItemAction: replaceMock }));

import { ReplaceItemDialog } from "./replace-item-dialog";

afterEach(() => {
  cleanup();
  replaceMock.mockReset();
});

const ITEM_ID = "11111111-2222-4333-8444-555555555555";

async function submit() {
  fireEvent.click(screen.getByRole("button", { name: t.connections.replaceItemAction }));
  await screen.findByRole("dialog");
  const input = screen.getByLabelText<HTMLInputElement>(
    t.connections.replaceItemDialog.itemIdLabel,
  );
  fireEvent.change(input, { target: { value: ITEM_ID } });
  fireEvent.click(screen.getByRole("checkbox", { name: t.consent.checkbox }));
  fireEvent.click(screen.getByRole("button", { name: t.connections.replaceItemDialog.submit }));
  return input;
}

const dialog = (householdName: string | null = "Casa A") => (
  <ReplaceItemDialog
    connectionId="conn-1"
    institutionName="Banco Exemplo"
    householdName={householdName}
  />
);

describe("ReplaceItemDialog", () => {
  it("sends the connection and the new Item ID, then closes", async () => {
    replaceMock.mockResolvedValue({ status: "success", message: "ok" });
    render(dialog());

    await submit();

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const sent = replaceMock.mock.calls[0]?.[1] as FormData;
    expect(sent.get("connectionId")).toBe("conn-1");
    expect(sent.get("providerItemId")).toBe(ITEM_ID);
    expect(sent.get("accepted")).toBe("on");
  });

  it("asks for consent, with the text to read, before sending", async () => {
    render(dialog());

    fireEvent.click(screen.getByRole("button", { name: t.connections.replaceItemAction }));
    await screen.findByRole("dialog");

    expect(screen.getByRole("button", { name: t.consent.readText })).toBeDefined();
    expect(screen.getByRole("checkbox", { name: t.consent.checkbox }).ariaChecked).toBe("false");
    expect(screen.getByRole("checkbox", { name: t.consent.checkbox }).ariaRequired).toBe("true");
  });

  it.each([
    ["Casa A", "Se vierem contas novas, elas entram em Casa A."],
    [null, "Se vierem contas novas, elas ficam sem casa até você movê-las."],
  ])("says where new accounts go when the default household is %s", async (name, sentence) => {
    render(dialog(name));

    fireEvent.click(screen.getByRole("button", { name: t.connections.replaceItemAction }));
    const opened = await screen.findByRole("dialog");

    const description = document.getElementById(opened.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain(sentence);
  });

  it("keeps what was typed and ties the refusal to the field", async () => {
    replaceMock.mockResolvedValue({
      status: "error",
      message: t.errors.differentAccounts,
      field: "providerItemId",
    });
    render(dialog());

    const input = await submit();

    const alert = await screen.findByRole("alert");
    expect(input.value).toBe(ITEM_ID);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(alert.id);
    expect(screen.getByRole("heading").textContent).toBe("Trocar o Item ID de Banco Exemplo");
  });
});
