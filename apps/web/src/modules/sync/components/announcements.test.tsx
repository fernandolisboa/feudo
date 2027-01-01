// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { interpolate } from "@/lib/interpolate";
import { Announcements, toastStrings } from "@/ui/toast";

import { t } from "../strings";

const actions = vi.hoisted(() => ({
  addConnectionAction: vi.fn(),
  deleteConnectionAction: vi.fn(),
  moveAccountAction: vi.fn(),
  relabelAccountAction: vi.fn(),
  removeCredentialsAction: vi.fn(),
  renameConnectionAction: vi.fn(),
  replaceConnectionItemAction: vi.fn(),
  syncNowAction: vi.fn(),
}));

vi.mock("../actions", () => actions);

import { AccountRowActions } from "./account-row-actions";
import { AddConnectionDialog } from "./add-connection-dialog";
import { DeleteConnectionDialog } from "./delete-connection-dialog";
import { ManualSyncControl } from "./manual-sync-control";
import { MoveAccountDialog } from "./move-account-dialog";
import { RemoveCredentialsDialog } from "./remove-credentials-dialog";
import { RenameConnectionDialog } from "./rename-connection-dialog";
import { ReplaceItemDialog } from "./replace-item-dialog";

afterEach(() => {
  cleanup();
  for (const action of Object.values(actions)) {
    action.mockReset();
  }
});

async function press(name: string | RegExp, role: "button" | "menuitem" = "button") {
  await act(async () => {
    fireEvent.click(await screen.findByRole(role, { name }));
  });
}

const region = () => screen.getByRole("status");

let removeRow: () => void = () => {};

function RemovableRow({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    removeRow = () => {
      setShown(false);
    };
  }, []);
  return shown ? children : null;
}

function renderScreen() {
  render(
    <Announcements>
      <RemovableRow>
        <DeleteConnectionDialog connectionId="conn-1" institutionName="Banco Exemplo" />
        <RemoveCredentialsDialog viewerId="user-1" />
      </RemovableRow>
      <RenameConnectionDialog connectionId="conn-2" institutionName="Banco Modelo" />
      <AccountRowActions
        accountId="acc-1"
        accountName="Conta"
        kind="joint"
        people={[]}
        sharedSince="2026-03-10"
        defaultSharedSince="2026-03-10"
        todayIso="2026-10-01"
      />
      <ManualSyncControl householdId="house-a" remaining={3} limit={3} hasFailures={false} />
    </Announcements>,
  );
}

async function rename() {
  await press("Renomear Banco Modelo");
  await press(t.connections.renameDialog.submit);
}

const success = (message: string) => ({ status: "success", message }) as const;

describe("success messages on Contas", () => {
  it("has an empty live region before anything happens", () => {
    renderScreen();

    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().textContent).toBe("");
  });

  it("keeps the region exposed to screen readers while a dialog is open", async () => {
    renderScreen();
    await press("Renomear Banco Modelo");

    expect(region().closest("[aria-hidden=true]")).toBeNull();
  });

  it("shows the message after the dialog closes", async () => {
    actions.renameConnectionAction.mockResolvedValue(success(t.connections.renameDialog.renamed));
    renderScreen();

    await rename();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(region().textContent).toContain(t.connections.renameDialog.renamed);
  });

  it.each([
    {
      name: "delete connection",
      action: actions.deleteConnectionAction,
      trigger: "Excluir conexão com Banco Exemplo",
      confirm: t.connections.deleteDialog.confirm,
      message: t.connections.deleteDialog.deleted,
    },
    {
      name: "remove credentials",
      action: actions.removeCredentialsAction,
      trigger: t.connections.removeCredentialsAction,
      confirm: t.connections.removeCredentialsDialog.confirm,
      message: t.connections.removeCredentialsDialog.removed,
    },
  ])(
    "$name still says it worked when its row leaves with the answer",
    async ({ action, trigger, confirm, message }) => {
      action.mockImplementation(() => {
        removeRow();
        return Promise.resolve(success(message));
      });
      renderScreen();

      await press(trigger);
      await press(confirm);

      expect(screen.queryByRole("button", { name: trigger })).toBeNull();
      expect(region().textContent).toContain(message);
    },
  );

  it("says it worked for marking an account individual, which has no dialog", async () => {
    actions.relabelAccountAction.mockResolvedValue(success(t.accounts.relabelled));
    renderScreen();

    await press(/Conta$/);
    await press(t.accounts.rowActions.markIndividual, "menuitem");

    expect(region().textContent).toContain(t.accounts.relabelled);
  });

  it("clears the message as soon as another action starts, and shows the next one", async () => {
    actions.renameConnectionAction.mockResolvedValue(success("Primeira. Segunda frase."));
    let answerSync: (state: { status: "idle" }) => void = () => {};
    actions.syncNowAction.mockReturnValue(new Promise((resolve) => (answerSync = resolve)));
    renderScreen();
    await rename();
    expect(region().textContent).toContain("Primeira. Segunda frase.");

    await press(t.manualSync.action);

    expect(region().textContent).toBe("");
    // A pending action would hold back every later test's transitions.
    await act(async () => {
      answerSync({ status: "idle" });
      await Promise.resolve();
    });
  });

  it("clears the message when the next one is refused", async () => {
    actions.renameConnectionAction
      .mockResolvedValueOnce(success(t.connections.renameDialog.renamed))
      .mockResolvedValueOnce({ status: "error", message: "Não deu." });
    renderScreen();
    await rename();

    await rename();

    expect(region().textContent).toBe("");
  });

  it("replaces an older message with the new one", async () => {
    actions.renameConnectionAction
      .mockResolvedValueOnce(success("Primeira."))
      .mockResolvedValueOnce(success("Segunda."));
    renderScreen();
    await rename();

    await rename();

    expect(region().textContent).toBe("Segunda.");
  });

  it("offers the dismiss button to the keyboard and to screen readers", async () => {
    actions.renameConnectionAction.mockResolvedValue(success(t.connections.renameDialog.renamed));
    renderScreen();
    await rename();

    const dismiss = screen.getByRole("button", { name: "Dispensar aviso" });

    expect(dismiss.tabIndex).toBe(0);
    expect(dismiss.closest("[aria-hidden=true]")).toBeNull();
  });

  it("can be dismissed", async () => {
    actions.renameConnectionAction.mockResolvedValue(success(t.connections.renameDialog.renamed));
    renderScreen();
    await rename();

    await press(toastStrings.ptBR.dismiss);

    expect(region().textContent).toBe("");
  });
});

describe("success messages of the connection dialogs", () => {
  const ITEM_ID = "11111111-2222-4333-8444-555555555555";

  async function fillItemIdAndConsent(label: string) {
    fireEvent.change(await screen.findByLabelText(label), { target: { value: ITEM_ID } });
    fireEvent.click(screen.getByRole("checkbox", { name: t.consent.checkbox }));
  }

  async function announced(message: string) {
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(region().textContent).toContain(message);
    });
  }

  it("announces an added connection", async () => {
    const message = t.connections.addDialog.added;
    actions.addConnectionAction.mockResolvedValue(success(message));
    render(
      <Announcements>
        <AddConnectionDialog viewerId="user-1" householdId="house-a" />
      </Announcements>,
    );

    await press(t.connections.addAction);
    await fillItemIdAndConsent(t.connections.addDialog.itemIdLabel);
    await press(t.connections.addDialog.submit);

    await announced(message);
  });

  it("announces a moved account", async () => {
    const message = t.connections.moveDialog.moved;
    actions.moveAccountAction.mockResolvedValue(success(message));
    render(
      <Announcements>
        <MoveAccountDialog
          accountId="acc-1"
          accountName="Conta"
          destinations={[{ id: "house-b", name: "Casa B" }]}
        />
      </Announcements>,
    );

    await press(/Conta$/);
    await press(t.connections.moveDialog.submit);

    await announced(message);
  });

  it("announces a replaced Item ID with what was closed and added", async () => {
    const message = [
      interpolate(t.connections.replaceItemDialog.closed, "{list}", "2 contas"),
      interpolate(t.connections.replaceItemDialog.arrived, "{list}", "1 conta"),
    ].join(" ");
    actions.replaceConnectionItemAction.mockResolvedValue(success(message));
    render(
      <Announcements>
        <ReplaceItemDialog
          connectionId="conn-1"
          institutionName="Banco Exemplo"
          householdName="Casa A"
        />
      </Announcements>,
    );

    await press(/^Trocar Item ID /);
    await fillItemIdAndConsent(t.connections.replaceItemDialog.itemIdLabel);
    await press(t.connections.replaceItemDialog.submit);

    await announced(message);
  });
});
