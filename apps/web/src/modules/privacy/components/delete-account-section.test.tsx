// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const requestAccountDeletionActionMock = vi.hoisted(() => vi.fn());
const callOrder = vi.hoisted(() => [] as string[]);
const clearOfflineCopiesMock = vi.hoisted(() =>
  vi.fn(() => {
    callOrder.push("clear");
    return Promise.resolve();
  }),
);

vi.mock("../actions", () => ({ requestAccountDeletionAction: requestAccountDeletionActionMock }));
vi.mock("@/platform/pwa/offline-copies", () => ({ clearOfflineCopies: clearOfflineCopiesMock }));

import { t } from "../strings";
import { DeleteAccountSection } from "./delete-account-section";

afterEach(() => {
  cleanup();
  requestAccountDeletionActionMock.mockReset();
  clearOfflineCopiesMock.mockClear();
  callOrder.length = 0;
  Reflect.deleteProperty(window.navigator, "onLine");
});

const props = {
  viewerId: "user-1",
  restorableUntil: "10/10/2026",
  households: [
    {
      name: "Casa Lisboa",
      lines: [
        "Casa Lisboa perde as transações de julho de 2026 a setembro de 2026.",
        "Bia passa a ser o responsável.",
      ],
    },
  ],
  othersAreTold: true,
};

describe("DeleteAccountSection", () => {
  it("shows what each household loses and who takes over before asking for confirmation", async () => {
    requestAccountDeletionActionMock.mockResolvedValue({ status: "error", message: "falhou" });
    render(<DeleteAccountSection {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir meu cadastro" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/até 10\/10\/2026/i)).toBeTruthy();
    expect(
      within(dialog).getByText(
        "Casa Lisboa perde as transações de julho de 2026 a setembro de 2026.",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText("Bia passa a ser o responsável.")).toBeTruthy();
    expect(
      within(dialog).getByText(
        "Os outros membros recebem um e-mail dizendo quais meses perdem dados.",
      ),
    ).toBeTruthy();
    expect(requestAccountDeletionActionMock).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir meu cadastro" }));

    expect(await within(dialog).findByText("falhou")).toBeTruthy();
    expect(requestAccountDeletionActionMock).toHaveBeenCalledTimes(1);
    expect(requestAccountDeletionActionMock).toHaveBeenCalledWith("user-1");
  });

  it("clears this browser's offline copies before asking for the deletion (ADR-0007)", async () => {
    requestAccountDeletionActionMock.mockImplementation(() => {
      callOrder.push("request");
      return Promise.resolve({ status: "error", message: "falhou" });
    });
    render(<DeleteAccountSection {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir meu cadastro" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir meu cadastro" }));

    await waitFor(() => {
      expect(callOrder).toEqual(["clear", "request"]);
    });
  });

  it("offline, refuses the deletion with a message and never calls the server", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    render(<DeleteAccountSection {...props} compact />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir meu cadastro" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir meu cadastro" }));

    expect(
      await within(dialog).findByText("Não foi possível agendar a exclusão. Tente novamente."),
    ).toBeTruthy();
    expect(requestAccountDeletionActionMock).not.toHaveBeenCalled();
  });

  it("keeps the onboarding version to a quiet link with no description", () => {
    render(<DeleteAccountSection {...props} compact />);

    expect(screen.queryByText(/Seu cadastro fica oculto/)).toBeNull();
    expect(screen.getByRole("button", { name: "Excluir meu cadastro" })).toBeTruthy();
  });

  it("says in one short paragraph what the person needs before asking", () => {
    render(<DeleteAccountSection {...props} />);

    expect(
      screen.getByText(
        "Você sai de todos os aparelhos e suas credenciais do Meu Pluggy são destruídas na hora. Por 7 dias, dá para cancelar entrando de novo; depois disso, seu cadastro, suas conexões e as transações delas são apagados de todas as casas.",
      ),
    ).toBeTruthy();
  });
});

describe("DeleteAccountSection dialog after a failure", () => {
  async function open() {
    fireEvent.click(screen.getByRole("button", { name: "Excluir meu cadastro" }));
    return screen.findByRole("dialog");
  }

  it("reopens without the previous error", async () => {
    requestAccountDeletionActionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(<DeleteAccountSection {...props} />);
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.deleteAccount.dialog.confirm }),
    );
    await screen.findByText("Não deu.");

    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.deleteAccount.dialog.cancel,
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
    requestAccountDeletionActionMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<DeleteAccountSection {...props} />);
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.deleteAccount.dialog.confirm }),
    );
    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.deleteAccount.dialog.cancel,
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
