// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { formatIsoDate } from "@/lib/format-date";
import { CONSENT_SCOPE_VERSION, currentConsentScopeText } from "../consent-text";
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
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);

    fireEvent.click(screen.getByRole("button", { name: t.connections.addAction }));

    const input = await screen.findByLabelText(t.form.institutionNameLabel);
    expect(input.getAttribute("name")).toBe("institutionName");
    expect(input.hasAttribute("required")).toBe(false);
  });

  it("keeps the Item ID, bank name and consent after an error", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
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
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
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
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
    await openDialog();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    fireEvent.click(consent());

    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("keeps what was typed when the request itself fails", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
    await openDialog();
    addMock.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    fireEvent.click(consent());

    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));

    expect((await screen.findByRole("alert")).textContent).toBe(t.errors.requestFailed);
    expect(itemId().value).toBe(ITEM_ID);
    expect(consent().getAttribute("aria-checked")).toBe("true");
  });

  it("offers the consent text above the checkbox, closed until asked for", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
    await openDialog();
    const trigger = screen.getByRole("button", { name: "Ler o texto de consentimento" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("O que o Feudo lê")).toBeNull();
    expect(
      trigger.compareDocumentPosition(consent()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(trigger);

    const panel = screen.getByRole("region", { name: "Texto de consentimento" });
    expect(panel.getAttribute("tabindex")).toBe("0");
    expect(panel.className).toContain("max-h-60");
    expect(panel.className).toContain("overflow-y-auto");
    expect(trigger.className).toContain("text-sm");
    expect(trigger.className).toContain("text-brand");
    expect(trigger.className).toContain("underline");
    const dialog = screen.getByRole("dialog");
    const shown = [...dialog.querySelectorAll("h3, h3 ~ p, h3 ~ ul > li")]
      .map((element) => element.textContent)
      .join(" ");
    expect(shown.replace(/\s+/g, " ")).toBe(currentConsentScopeText().replace(/\s+/g, " "));
    expect(
      screen.getByText(`Versão do texto de consentimento: ${formatIsoDate(CONSENT_SCOPE_VERSION)}`),
    ).toBeDefined();
    expect(addMock).not.toHaveBeenCalled();
  });
});

describe("AddConnectionDialog household", () => {
  it("sends the household on screen", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
    await fillAndFail();

    const formData = (addMock.mock.calls[0] as [unknown, FormData])[1];
    expect(formData.get("householdId")).toBe("house-a");
    expect(formData.get("viewerId")).toBe("user-1");
  });
});

describe("AddConnectionDialog Item ID error", () => {
  async function submitRefused(field?: "providerItemId") {
    addMock.mockResolvedValue({ status: "error", message: "Não deu.", field });
    await openDialog();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    fireEvent.click(consent());
    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));
    return screen.findByRole("alert");
  }

  it("ties the message to the field and moves focus there", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);

    const alert = await submitRefused("providerItemId");

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(itemId().getAttribute("aria-invalid")).toBe("true");
    expect(itemId().getAttribute("aria-describedby")).toBe(
      `${alert.id} add-connection-item-id-help`,
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(itemId());
    });
  });

  it("leaves the field alone for an error about something else", async () => {
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);

    await submitRefused();

    expect(itemId().getAttribute("aria-invalid")).toBeNull();
    expect(itemId().getAttribute("aria-describedby")).toBe("add-connection-item-id-help");
  });
});

describe("AddConnectionDialog accounts that look alike", () => {
  const leaveOut = () =>
    screen.queryByRole("checkbox", { name: t.connections.confirmations.leaveOut });

  it("asks to confirm, keeps the tick, and forgets it when the Item ID changes", async () => {
    addMock.mockResolvedValue({
      status: "error",
      message: "Já estão no Feudo.",
      field: "providerItemId",
      confirmable: { itemId: ITEM_ID, confirmation: "leaveOut" },
    });
    render(<AddConnectionDialog viewerId="user-1" householdId="house-a" />);
    await openDialog();
    expect(leaveOut()).toBeNull();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    fireEvent.click(screen.getByRole("checkbox", { name: t.consent.checkbox }));
    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));

    const box = await screen.findByRole("checkbox", { name: t.connections.confirmations.leaveOut });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: t.connections.addDialog.submit }));

    await waitFor(() => {
      expect(addMock).toHaveBeenCalledTimes(2);
    });
    expect((addMock.mock.calls[1]?.[1] as FormData).get("confirmation")).toBe("leaveOut");
    await waitFor(() => {
      expect(leaveOut()?.getAttribute("aria-checked")).toBe("true");
    });

    fireEvent.change(itemId(), { target: { value: `${ITEM_ID.slice(0, -1)}6` } });
    expect(leaveOut()).toBeNull();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    expect(leaveOut()?.getAttribute("aria-checked")).toBe("false");
  });
});
