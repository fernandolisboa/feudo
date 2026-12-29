// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { updateReserveMarkAction } = vi.hoisted(() => ({ updateReserveMarkAction: vi.fn() }));

vi.mock("../actions", () => ({ updateReserveMarkAction }));

import { interpolate } from "@/lib/interpolate";

import { t } from "../strings";
import { ReserveMarkDialog } from "./reserve-mark-dialog";

const FAILED = { status: "error", message: t.errors.accountNotFound };

afterEach(() => {
  cleanup();
  updateReserveMarkAction.mockReset();
});

async function open() {
  fireEvent.click(
    screen.getByRole("button", {
      name: interpolate(t.positions.adjustFor, "{account}", "Poupança"),
    }),
  );
  await screen.findByRole("dialog");
}

async function submitWithSwitchOn() {
  render(
    <ReserveMarkDialog
      accountId="account-1"
      accountName="Poupança"
      edit={{
        isReserve: false,
        liquidity: "daily",
        institutionChoice: "auto",
        asksLiquidity: true,
        asksInstitution: true,
        automaticInstitutionName: null,
      }}
      institutionOptions={[]}
    />,
  );
  await open();
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByRole("button", { name: t.markDialog.submit }));
}

const checked = () => screen.getByRole("switch").getAttribute("aria-checked");
const cancelButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: t.markDialog.cancel });

describe("ReserveMarkDialog", () => {
  it("keeps the choice after an error, and sends the selects with it", async () => {
    updateReserveMarkAction.mockResolvedValue(FAILED);

    await submitWithSwitchOn();
    await screen.findByRole("alert");

    expect(checked()).toBe("true");
    const data: unknown = updateReserveMarkAction.mock.calls[0]?.[1];
    if (!(data instanceof FormData)) throw new Error("no form data");
    expect(Object.fromEntries(data)).toMatchObject({
      accountId: "account-1",
      isReserve: "true",
      liquidity: "daily",
      institutionId: "auto",
    });
  });

  it("reopens clean after an error", async () => {
    updateReserveMarkAction.mockResolvedValue(FAILED);
    await submitWithSwitchOn();
    await screen.findByRole("alert");
    await waitFor(() => {
      expect(cancelButton().disabled).toBe(false);
    });

    fireEvent.click(cancelButton());
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await open();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(checked()).toBe("false");
  });

  it("stays open while saving, and shows the error", async () => {
    let finish: (state: unknown) => void = () => undefined;
    updateReserveMarkAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await submitWithSwitchOn();
    await waitFor(() => {
      expect(cancelButton().disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish(FAILED);
      return Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toBe(t.errors.accountNotFound);
  });

  it("closes once the mark is saved", async () => {
    updateReserveMarkAction.mockResolvedValue({ status: "success", message: "ok" });

    await submitWithSwitchOn();

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
