// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
import { Announcements } from "./announcements";
import { DeleteConnectionDialog } from "./delete-connection-dialog";
import { ManualSyncControl } from "./manual-sync-control";
import { RemoveCredentialsDialog } from "./remove-credentials-dialog";
import { RenameConnectionDialog } from "./rename-connection-dialog";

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
        <RemoveCredentialsDialog />
      </RemovableRow>
      <RenameConnectionDialog connectionId="conn-2" institutionName="Banco Modelo" />
      <AccountRowActions
        accountId="acc-1"
        accountName="Conta"
        label="shared"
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

  it("can be dismissed", async () => {
    actions.renameConnectionAction.mockResolvedValue(success(t.connections.renameDialog.renamed));
    renderScreen();
    await rename();

    await press(t.announcement.dismiss);

    expect(region().textContent).toBe("");
  });
});
