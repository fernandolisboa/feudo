// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
}));

vi.mock("../actions", () => actions);

import { AccountRowActions } from "./account-row-actions";
import { AddConnectionDialog } from "./add-connection-dialog";
import { DeleteConnectionDialog } from "./delete-connection-dialog";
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

const cases = [
  {
    name: "add connection",
    element: <AddConnectionDialog viewerId="user-1" householdId="house-a" />,
    action: actions.addConnectionAction,
    open: async () => {
      await press(t.connections.addAction);
      fireEvent.change(screen.getByLabelText(t.connections.addDialog.itemIdLabel), {
        target: { value: "11111111-2222-4333-8444-555555555555" },
      });
      fireEvent.click(screen.getByRole("checkbox"));
    },
    submit: t.connections.addDialog.submit,
    pending: t.connections.addDialog.submitting,
    cancel: t.connections.addDialog.cancel,
  },
  {
    name: "rename connection",
    element: <RenameConnectionDialog connectionId="conn-1" institutionName="Banco Exemplo" />,
    action: actions.renameConnectionAction,
    open: () => press(/^Renomear /),
    submit: t.connections.renameDialog.submit,
    pending: t.connections.renameDialog.submitting,
    cancel: t.connections.renameDialog.cancel,
  },
  {
    name: "replace Item ID",
    element: (
      <ReplaceItemDialog
        connectionId="conn-1"
        institutionName="Banco Exemplo"
        householdName={null}
      />
    ),
    action: actions.replaceConnectionItemAction,
    open: async () => {
      await press(/^Trocar Item ID /);
      fireEvent.change(screen.getByLabelText(t.connections.replaceItemDialog.itemIdLabel), {
        target: { value: "11111111-2222-4333-8444-555555555555" },
      });
      fireEvent.click(screen.getByRole("checkbox"));
    },
    submit: t.connections.replaceItemDialog.submit,
    pending: t.connections.replaceItemDialog.submitting,
    cancel: t.connections.replaceItemDialog.cancel,
  },
  {
    name: "delete connection",
    element: <DeleteConnectionDialog connectionId="conn-1" institutionName="Banco Exemplo" />,
    action: actions.deleteConnectionAction,
    open: () => press(/^Excluir conexão /),
    submit: t.connections.deleteDialog.confirm,
    pending: t.connections.deleteDialog.submitting,
    cancel: t.connections.deleteDialog.cancel,
  },
  {
    name: "move account",
    element: (
      <MoveAccountDialog
        accountId="acc-1"
        accountName="Conta"
        destinations={[{ id: "house-b", name: "Casa B" }]}
      />
    ),
    action: actions.moveAccountAction,
    open: () => press(/^Mover Conta/),
    submit: t.connections.moveDialog.submit,
    pending: t.connections.moveDialog.submitting,
    cancel: t.connections.moveDialog.cancel,
  },
  {
    name: "remove credentials",
    element: <RemoveCredentialsDialog viewerId="user-1" />,
    action: actions.removeCredentialsAction,
    open: () => press(t.connections.removeCredentialsAction),
    submit: t.connections.removeCredentialsDialog.confirm,
    pending: t.connections.removeCredentialsDialog.submitting,
    cancel: t.connections.removeCredentialsDialog.cancel,
  },
  {
    name: "shared since date",
    element: (
      <AccountRowActions
        accountId="acc-1"
        accountName="Conta"
        kind="individual"
        people={[]}
        sharedSince={null}
        defaultSharedSince="2026-03-10"
        todayIso="2026-10-01"
      />
    ),
    action: actions.relabelAccountAction,
    open: async () => {
      await press(/Conta$/);
      await press(t.accounts.rowActions.markShared, "menuitem");
    },
    submit: t.accounts.sharedDialog.submit,
    pending: t.accounts.sharedDialog.submitting,
    cancel: t.accounts.sharedDialog.cancel,
  },
];

describe("dialogs held while sending", () => {
  it.each(cases)(
    "$name stays open until the answer, so its error is not lost",
    async ({ element, action, open, submit, pending, cancel }) => {
      let answer: (state: { status: "error"; message: string }) => void = () => {};
      action.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      render(element);
      await open();
      await press(submit);

      expect(screen.getByRole("button", { name: pending })).toHaveProperty("disabled", true);
      expect(screen.getByRole("button", { name: cancel })).toHaveProperty("disabled", true);
      await act(async () => {
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: "Fechar" })).toHaveProperty("disabled", true);
      await press("Fechar");
      expect(screen.getByRole("dialog")).toBeDefined();

      await act(async () => {
        answer({ status: "error", message: "Não deu." });
        await Promise.resolve();
      });

      expect(screen.getByRole("alert").textContent).toContain("Não deu.");
      expect(screen.getByRole("button", { name: "Fechar" })).toHaveProperty("disabled", false);
    },
  );
});

describe("a dialog opened again after a refusal", () => {
  const refusable = cases.filter(({ name }) =>
    ["delete connection", "move account", "remove credentials"].includes(name),
  );

  it.each(refusable)(
    "$name does not show the old error",
    async ({ element, action, open, submit, cancel }) => {
      action.mockResolvedValue({ status: "error", message: "Não deu." });
      render(element);
      await open();
      await press(submit);
      expect(screen.getByRole("alert").textContent).toContain("Não deu.");

      await press(cancel);
      await open();

      expect(screen.getByRole("dialog")).toBeDefined();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});

describe("dialogs whose request never arrives", () => {
  const dropped = cases.filter(({ name }) =>
    ["replace Item ID", "delete connection", "move account", "remove credentials"].includes(name),
  );

  it.each(dropped)(
    "$name says the request did not go through",
    async ({ element, action, open, submit }) => {
      action.mockRejectedValue(new TypeError("Failed to fetch"));
      render(element);
      await open();
      await press(submit);

      expect(screen.getByRole("alert").textContent).toContain(t.errors.requestFailed);
      expect(screen.getByRole("dialog")).toBeDefined();
    },
  );
});
