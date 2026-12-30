// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

vi.mock("../actions", () => ({
  addConnectionAction: vi.fn(),
  countHeldAccountAction: vi.fn(),
  deleteConnectionAction: vi.fn(),
  moveAccountAction: vi.fn(),
  removeCredentialsAction: vi.fn(() => Promise.resolve({ status: "idle" })),
  renameConnectionAction: vi.fn(),
  replaceConnectionItemAction: vi.fn(),
}));

import { countHeldAccountAction, removeCredentialsAction } from "../actions";
import { ConnectionsPanel } from "./connections-panel";
import type { ConnectionSummary, HeldOutAccount, OwnedAccount } from "../repository";

afterEach(() => {
  cleanup();
});

const connection: ConnectionSummary = {
  id: "conn-1",
  provider: "pluggy",
  providerItemId: "item-1",
  institutionName: "Itaú",
  lastSyncedAt: null,
  lastSyncError: null,
  accountsCount: 2,
  defaultHouseholdName: "Casa B",
  createdAt: new Date("2026-09-01T00:00:00Z"),
};

const assigned: OwnedAccount = {
  id: "acc-assigned",
  connectionId: "conn-1",
  name: "Conta corrente",
  type: "checking",
  householdId: "house-a",
  householdName: "Casa A",
  heldOut: null,
};

const unassigned: OwnedAccount = {
  id: "acc-unassigned",
  connectionId: "conn-1",
  name: "Poupança",
  type: "savings",
  householdId: null,
  householdName: null,
  heldOut: null,
};

function renderPanel(ownHouseholds: { id: string; name: string }[]) {
  render(
    <ConnectionsPanel
      viewerId="user-1"
      householdId="house-a"
      connections={[connection]}
      ownedAccounts={[assigned, unassigned]}
      ownHouseholds={ownHouseholds}
      hasCredentials
      credentialsSavedAt={new Date("2026-09-01T00:00:00Z")}
      timeZone="America/Sao_Paulo"
    />,
  );
}

describe("ConnectionsPanel accounts", () => {
  it("shows each account's household, flags an unassigned one and offers only other households", async () => {
    renderPanel([
      { id: "house-a", name: "Casa A" },
      { id: "house-b", name: "Casa B" },
    ]);

    expect(screen.getByText("Em Casa A")).toBeDefined();
    expect(screen.getByText(t.connections.accountUnassigned)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Mover Conta corrente" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Casa B")).toBeDefined();
    expect(within(dialog).queryByText("Casa A")).toBeNull();
  });

  it("offers no move when the account already sits in the owner's only household", () => {
    renderPanel([{ id: "house-a", name: "Casa A" }]);

    expect(screen.queryByRole("button", { name: "Mover Conta corrente" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mover Poupança" })).toBeDefined();
  });
});

describe("ConnectionsPanel account left out of a household", () => {
  const sameAs = { institutionName: "Inter", personName: "Ana", isOwn: false, closed: false };
  const renderHeld = (heldOut: Partial<HeldOutAccount>) => {
    render(
      <ConnectionsPanel
        viewerId="user-1"
        householdId="house-a"
        connections={[connection]}
        ownedAccounts={[
          {
            ...unassigned,
            heldOut: { householdId: "house-a", householdName: "Casa A", sameAs, ...heldOut },
          },
        ]}
        ownHouseholds={[
          { id: "house-a", name: "Casa A" },
          { id: "house-b", name: "Casa B" },
        ]}
        hasCredentials
        credentialsSavedAt={new Date("2026-09-01T00:00:00Z")}
        timeZone="America/Sao_Paulo"
      />,
    );
  };

  it.each([
    [{}, "Fora de Casa A: é a conta que Ana conectou em Inter."],
    [
      { sameAs: { ...sameAs, closed: true } },
      "Fora de Casa A: é a conta que Ana conectou em Inter, que está encerrada.",
    ],
    [{ sameAs: { ...sameAs, isOwn: true } }, "Fora de Casa A: é a conta da sua conexão Inter."],
    [
      { sameAs: { ...sameAs, isOwn: true, closed: true } },
      "Fora de Casa A: é a conta da sua conexão Inter, que está encerrada.",
    ],
    [{ sameAs: null }, "Fora de Casa A, para não contar duas vezes."],
  ])("says why on its row (%o)", (heldOut, text) => {
    renderHeld(heldOut);

    expect(screen.getByText(text)).toBeDefined();
    expect(screen.queryByText(t.connections.accountUnassigned)).toBeNull();
  });

  it("counts it again from its row", async () => {
    vi.mocked(countHeldAccountAction).mockResolvedValue({ status: "success", message: "ok" });
    renderHeld({});

    await act(async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: "Contar como outra conta: Poupança" }),
      );
    });

    const form = vi.mocked(countHeldAccountAction).mock.lastCall?.[1];
    expect(form?.get("accountId")).toBe("acc-unassigned");
  });

  it("offers Mover only to the households it is not out of", async () => {
    renderHeld({});

    fireEvent.click(screen.getByRole("button", { name: "Mover Poupança" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Casa B")).toBeDefined();
    expect(within(dialog).queryByText("Casa A")).toBeNull();
  });
});

describe("ConnectionsPanel sync failure", () => {
  it("says why the connection's last sync failed", () => {
    render(
      <ConnectionsPanel
        viewerId="user-1"
        householdId="house-a"
        connections={[{ ...connection, lastSyncError: "provider_unavailable" }]}
        ownedAccounts={[]}
        ownHouseholds={[]}
        hasCredentials
        credentialsSavedAt={new Date("2026-09-01T00:00:00Z")}
        timeZone="America/Sao_Paulo"
      />,
    );

    expect(
      screen.getByText(
        "Última sincronização falhou: o Meu Pluggy não respondeu. Tente de novo mais tarde.",
      ),
    ).toBeDefined();
  });
});

describe("ConnectionsPanel deletion", () => {
  it("says what deleting a connection loses and what connecting again brings back", async () => {
    renderPanel([{ id: "house-a", name: "Casa A" }]);

    fireEvent.click(screen.getByRole("button", { name: "Excluir conexão com Itaú" }));
    const dialog = await screen.findByRole("dialog");
    const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    const paragraphs = [...(description?.querySelectorAll("p") ?? [])];
    expect(paragraphs).toHaveLength(2);
    expect(description?.closest("p")).toBeNull();
    const text = paragraphs.map((paragraph) => paragraph.textContent).join(" ");

    for (const phrase of [
      "sem como desfazer",
      "as transações, as categorias escolhidas à mão",
      "as marcações (transferência interna, conta conjunta, reserva) e os vínculos.",
      "voltam só as contas que o Meu Pluggy ainda lista e, no máximo, os últimos 12 meses de transações.",
      "Nada muda no Meu Pluggy.",
    ]) {
      expect(text).toContain(phrase);
    }
  });
});

describe("ConnectionsPanel Item ID replacement", () => {
  it("names the connection's default household, not the active one", async () => {
    renderPanel([{ id: "house-a", name: "Casa A" }]);

    fireEvent.click(screen.getByRole("button", { name: /^Trocar Item ID / }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Se vierem contas novas, elas entram em Casa B.");
  });

  it.each([true, false])("is offered only with saved credentials (%s)", (hasCredentials) => {
    render(
      <ConnectionsPanel
        viewerId="user-1"
        householdId="house-a"
        connections={[connection]}
        ownedAccounts={[]}
        ownHouseholds={[]}
        hasCredentials={hasCredentials}
        credentialsSavedAt={hasCredentials ? new Date("2026-09-01T00:00:00Z") : null}
        timeZone="America/Sao_Paulo"
      />,
    );

    expect(screen.queryByRole("button", { name: /^Trocar Item ID / }) !== null).toBe(
      hasCredentials,
    );
  });
});

describe("ConnectionsPanel rows", () => {
  it("names each row button after its connection, starting with the visible text", () => {
    renderPanel([{ id: "house-a", name: "Casa A" }]);

    for (const [name, visible] of [
      ["Renomear Itaú", t.connections.renameAction],
      ["Trocar Item ID de Itaú", t.connections.replaceItemAction],
      ["Excluir conexão com Itaú", t.connections.deleteAction],
    ] as const) {
      expect(screen.getByRole("button", { name }).textContent).toBe(visible);
    }
  });

  it.each([
    [0, "0 contas"],
    [1, "1 conta"],
    [2, "2 contas"],
  ])("counts %i accounts", (accountsCount, text) => {
    render(
      <ConnectionsPanel
        viewerId="user-1"
        householdId="house-a"
        connections={[{ ...connection, accountsCount }]}
        ownedAccounts={[]}
        ownHouseholds={[]}
        hasCredentials={false}
        credentialsSavedAt={null}
        timeZone="America/Sao_Paulo"
      />,
    );

    expect(screen.getByText(new RegExp(`^${text} · `))).toBeDefined();
  });
});

describe("ConnectionsPanel credentials", () => {
  it("removes them for the person the screen was rendered for", async () => {
    renderPanel([{ id: "house-a", name: "Casa A" }]);

    fireEvent.click(screen.getByRole("button", { name: t.connections.removeCredentialsAction }));
    const dialog = await screen.findByRole("dialog");
    await act(() => {
      fireEvent.click(
        within(dialog).getByRole("button", {
          name: t.connections.removeCredentialsDialog.confirm,
        }),
      );
      return Promise.resolve();
    });

    expect(removeCredentialsAction).toHaveBeenCalledWith("user-1");
  });
});
