// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { requestHouseholdDeletionAction } = vi.hoisted(() => ({
  requestHouseholdDeletionAction: vi.fn(),
}));

vi.mock("../actions", () => ({ requestHouseholdDeletionAction }));

import { t } from "../strings";
import { DeleteHouseholdSection } from "./delete-household-section";

afterEach(() => {
  cleanup();
});

describe("DeleteHouseholdSection", () => {
  it("says it briefly, and names both places a restore can be made from", async () => {
    render(
      <DeleteHouseholdSection
        householdId="h-1"
        householdName="Casa"
        restorableUntil="10/10/2026"
      />,
    );

    expect(
      screen.getByText(
        "A casa some para todos na hora. Você tem 7 dias para restaurá-la; depois disso, tudo o que é dela é apagado. As conexões bancárias continuam com quem as fez.",
      ),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Excluir casa" }));

    expect(
      await screen.findByText(
        "Todos os membros perdem o acesso agora, e os convites pendentes são cancelados. Até 10/10/2026, você pode restaurá-la em Configurações, na parte Privacidade, ou na tela de criar casa; depois disso, ela é apagada de vez.",
      ),
    ).not.toBeNull();
  });
});

describe("DeleteHouseholdSection dialog after a failure", () => {
  async function open() {
    fireEvent.click(screen.getByRole("button", { name: "Excluir casa" }));
    return screen.findByRole("dialog");
  }

  it("reopens without the previous error", async () => {
    requestHouseholdDeletionAction.mockResolvedValue({ status: "error", message: "Não deu." });
    render(
      <DeleteHouseholdSection
        householdId="h-1"
        householdName="Casa"
        restorableUntil="10/10/2026"
      />,
    );
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.casa.deleteHousehold.dialog.confirm }),
    );
    await screen.findByText("Não deu.");

    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.casa.deleteHousehold.dialog.cancel,
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(false);
    });
    fireEvent.click(cancel);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await open();

    expect(screen.queryByText("Não deu.")).toBeNull();
  });

  it("stays open while the action runs, and shows its error", async () => {
    let finish: (state: unknown) => void = () => undefined;
    requestHouseholdDeletionAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <DeleteHouseholdSection
        householdId="h-1"
        householdName="Casa"
        restorableUntil="10/10/2026"
      />,
    );
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.casa.deleteHousehold.dialog.confirm }),
    );
    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.casa.deleteHousehold.dialog.cancel,
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish({ status: "error", message: "Não deu." });
      return Promise.resolve();
    });
    expect(screen.getByText("Não deu.")).not.toBeNull();
  });
});
