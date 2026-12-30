// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const moveAccountAction = vi.hoisted(() => vi.fn());
vi.mock("../actions", () => ({ moveAccountAction }));

import { MoveAccountDialog } from "./move-account-dialog";

afterEach(() => {
  cleanup();
  moveAccountAction.mockReset();
});

const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(await screen.findByRole("button", { name }));
  });

describe("MoveAccountDialog", () => {
  it("asks for a confirmation only once the household is said to have the account", async () => {
    moveAccountAction.mockResolvedValue({
      status: "error",
      message: "Essa conta já está nessa casa.",
      repeatedIn: "house-b",
    });
    render(
      <MoveAccountDialog
        accountId="acc-1"
        accountName="Conjunta"
        destinations={[{ id: "house-b", name: "Casa B" }]}
      />,
    );
    await press("Mover Conjunta");
    expect(screen.queryByRole("checkbox")).toBeNull();

    await press(t.connections.moveDialog.submit);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: t.connections.confirmations.move }),
    );
    await press(t.connections.moveDialog.submit);

    const sent = moveAccountAction.mock.calls.map(([, form]) =>
      Object.fromEntries(form as FormData),
    );
    expect(sent).toEqual([
      { accountId: "acc-1", householdId: "house-b" },
      { accountId: "acc-1", householdId: "house-b", confirmation: "move" },
    ]);
  });

  it("drops the question when another household is picked", async () => {
    moveAccountAction.mockResolvedValue({
      status: "error",
      message: "Essa conta já está nessa casa.",
      repeatedIn: "house-b",
    });
    render(
      <MoveAccountDialog
        accountId="acc-1"
        accountName="Conjunta"
        destinations={[
          { id: "house-b", name: "Casa B" },
          { id: "house-c", name: "Casa C" },
        ]}
      />,
    );
    await press("Mover Conjunta");
    await press(t.connections.moveDialog.submit);
    expect(await screen.findByRole("alert")).toBeDefined();

    await act(async () => {
      fireEvent.click(screen.getByRole("combobox"));
      await Promise.resolve();
    });
    await act(async () => {
      const option = await screen.findByRole("option", { name: "Casa C" });
      fireEvent.pointerDown(option, { pointerType: "mouse" });
      fireEvent.click(option);
    });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
