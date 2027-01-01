// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const relabelMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ relabelAccountAction: relabelMock }));

import type { HouseholdAccount } from "../repository";
import { ACCOUNTS_PAGE_SIZE, AccountsTable } from "./accounts-table";

afterEach(() => {
  cleanup();
  relabelMock.mockReset();
});

const NOW = new Date("2026-10-01T15:00:00Z");

const base: HouseholdAccount = {
  id: "acc-1",
  connectionId: "conn-1",
  institutionName: "Itaú",
  name: "Conta corrente",
  type: "checking",
  productType: null,
  balanceCentavos: 0,
  currency: "BRL",
  label: "individual",
  sharedSince: null,
  kind: "individual",
  people: [{ userId: "user-1", name: "Ana" }],
  pickedMemberIds: [],
  heldCopyOwnerIds: [],
  ratePpm: null,
  rateType: null,
  dueDate: null,
  connectedByUserId: "user-1",
  connectedByName: "Ana",
  syncedAt: new Date("2026-10-01T09:10:00Z"),
  closedAt: null,
  connectionSyncedAt: new Date("2026-10-01T09:10:00Z"),
  lastSyncError: null,
  providerUpdatedAt: null,
};

describe("AccountsTable freshness", () => {
  it("shows when each account was last updated, in the household's own day", () => {
    render(
      <AccountsTable
        accounts={[
          base,
          {
            ...base,
            id: "acc-2",
            name: "Poupança",
            syncedAt: new Date("2026-09-28T09:10:00Z"),
            connectionSyncedAt: new Date("2026-09-28T09:10:00Z"),
          },
        ]}
        members={[]}
        viewerUserId="someone-else"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );

    expect(screen.getByText("hoje, 06:10").className).not.toContain("text-warning");
    expect(screen.getByText("28/09/2026, 06:10").className).toContain("text-warning");
  });
});

describe("AccountsTable data age", () => {
  it("shows when the provider last read the bank, not when Feudo asked", () => {
    render(
      <AccountsTable
        accounts={[{ ...base, providerUpdatedAt: new Date("2026-09-27T09:10:00Z") }]}
        members={[]}
        viewerUserId="someone-else"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );

    expect(screen.getByText("27/09/2026, 06:10").className).toContain("text-warning");
    expect(screen.queryByText("hoje, 06:10")).toBeNull();
  });
});

describe("AccountsTable closed accounts", () => {
  it("says when an account was found closed instead of its frozen last update", () => {
    const stale = new Date("2026-09-10T09:10:00Z");
    render(
      <AccountsTable
        accounts={[
          {
            ...base,
            name: "CDB Banco X",
            type: "investment",
            syncedAt: stale,
            connectionSyncedAt: stale,
            closedAt: new Date("2026-09-11T09:10:00Z"),
          },
        ]}
        members={[]}
        viewerUserId="someone-else"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );

    expect(screen.getByText("Encerrada em 11/09/2026").className).not.toContain("text-warning");
    expect(screen.queryByText("10/09/2026, 06:10")).toBeNull();
    expect(screen.getByText("R$ 0,00")).toBeDefined();
  });
});

describe("AccountsTable pages and cards", () => {
  it("shows ten accounts per page instead of growing without limit", () => {
    const accounts = Array.from({ length: ACCOUNTS_PAGE_SIZE + 6 }, (_, index) => ({
      ...base,
      id: `acc-${String(index)}`,
      name: `Conta ${String(index + 1)}`,
    }));
    render(
      <AccountsTable
        accounts={accounts}
        members={[]}
        viewerUserId="someone-else"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );

    expect(screen.getByText("Conta 10")).toBeDefined();
    expect(screen.queryByText("Conta 11")).toBeNull();
    expect(screen.getByText("Página 1 de 2 · 16 contas")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Página 2" }));

    expect(screen.getByText("Conta 16")).toBeDefined();
    expect(screen.queryByText("Conta 10")).toBeNull();
  });

  it("leads each card with the account and labels every other line", () => {
    render(
      <AccountsTable
        accounts={[base]}
        members={[]}
        viewerUserId="user-1"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );

    const cells = screen.getAllByRole("cell");
    expect(cells.map((cell) => cell.dataset.card ?? cell.dataset.label)).toEqual([
      "title",
      "Rótulo",
      "Conectada por",
      "Atualização",
      "aside",
      "menu",
    ]);
    expect(cells[0]?.textContent).toBe("Conta correnteItaú · Conta corrente");
  });
});

describe("AccountsTable joint accounts", () => {
  function renderTable(account: Partial<HouseholdAccount>, analysisStart: string | null = null) {
    render(
      <AccountsTable
        accounts={[{ ...base, ...account }]}
        members={[]}
        viewerUserId="user-1"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={analysisStart}
      />,
    );
  }

  async function choose(item: string) {
    fireEvent.click(screen.getByRole("button", { name: "Ações: Conta corrente" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  }

  function dateField(): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>("Conjunta desde");
  }

  it("says since when a joint account is shared", () => {
    renderTable({ label: "shared", kind: "joint", sharedSince: "2026-03-10" });

    expect(screen.getByText("Conta conjunta")).not.toBeNull();
    expect(screen.getByText("desde 10/03/2026")).not.toBeNull();
  });

  it("shows no date for a joint account marked before dates existed", () => {
    renderTable({ label: "shared", kind: "joint", sharedSince: null });

    expect(screen.queryByText(/^desde/)).toBeNull();
  });

  it("asks for the date when marking as joint, starting at the analysis start", async () => {
    renderTable({}, "2026-03-10");
    await choose("Marcar como conjunta ou compartilhada");

    expect(dateField().value).toBe("2026-03-10");
    expect(dateField().required).toBe(true);
    expect(dateField().max).toBe("2026-10-01");
  });

  it("starts the date at today without an analysis start", async () => {
    renderTable({});
    await choose("Marcar como conjunta ou compartilhada");

    expect(dateField().value).toBe("2026-10-01");
  });

  it("changes the date of a joint account from the one it has", async () => {
    renderTable({ label: "shared", kind: "joint", sharedSince: "2026-05-01" }, "2026-03-10");
    await choose("Alterar compartilhamento");

    expect(dateField().value).toBe("2026-05-01");
  });

  it("keeps the chosen date after an error, so saving again sends it", async () => {
    relabelMock.mockResolvedValue({ status: "error", message: "Não deu." });
    renderTable({});
    await choose("Marcar como conjunta ou compartilhada");
    fireEvent.change(dateField(), { target: { value: "2026-04-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByRole("alert");

    expect(dateField().value).toBe("2026-04-02");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(relabelMock).toHaveBeenCalledTimes(2);
    });
    expect((relabelMock.mock.calls[1]?.[1] as FormData).get("sharedSince")).toBe("2026-04-02");
  });

  it("leaves no error behind when the dialog closes, nor shows it on reopening", async () => {
    relabelMock.mockResolvedValue({ status: "error", message: "Não deu." });
    renderTable({});
    await choose("Marcar como conjunta ou compartilhada");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByRole("alert");
    // "Cancelar" is ignored until the effect releasing the hold has run, which can be after the
    // error is on screen. That effect also re-enables the X.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Fechar" })).toHaveProperty("disabled", false);
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.queryByText("Não deu.")).toBeNull();

    await choose("Marcar como conjunta ou compartilhada");
    expect(screen.queryByText("Não deu.")).toBeNull();
    expect(dateField().value).toBe("2026-10-01");
  });

  it("clears an earlier row error once a new date is saved", async () => {
    relabelMock.mockResolvedValueOnce({ status: "error", message: "Não deu." });
    renderTable({ label: "shared", kind: "joint", sharedSince: "2026-03-10" });
    await choose("Marcar como conta individual");
    await screen.findByText("Não deu.");

    relabelMock.mockResolvedValueOnce({ status: "success", message: "Rótulo atualizado." });
    await choose("Alterar compartilhamento");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.queryByText("Não deu.")).toBeNull();
  });
});

describe("AccountsTable account people", () => {
  const MEMBERS = [
    { memberId: "m-ana", userId: "user-1", name: "Ana" },
    { memberId: "m-bia", userId: "user-2", name: "Bia" },
    { memberId: "m-caio", userId: "user-3", name: "Caio" },
  ];

  function renderTable(account: Partial<HouseholdAccount> = {}) {
    render(
      <AccountsTable
        accounts={[{ ...base, ...account }]}
        members={MEMBERS}
        viewerUserId="user-1"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );
  }

  async function open(item: string) {
    fireEvent.click(screen.getByRole("button", { name: "Ações: Conta corrente" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  }

  function sent(): FormData {
    return relabelMock.mock.calls[0]?.[1] as FormData;
  }

  it("shows a shared account's kind and everyone it belongs to", () => {
    renderTable({
      label: "shared",
      kind: "shared",
      sharedSince: "2026-03-10",
      people: MEMBERS.map(({ userId, name }) => ({ userId, name })),
    });

    expect(screen.getByText("Conta compartilhada")).not.toBeNull();
    expect(screen.getByText("Ana, Bia e Caio")).not.toBeNull();
    expect(screen.getByText("desde 10/03/2026")).not.toBeNull();
  });

  it("names nobody on an individual account", () => {
    renderTable();

    expect(screen.queryByText("Ana", { selector: "span" })).toBeNull();
  });

  it("offers one box per other member and sends the ticked ones with the kind", async () => {
    relabelMock.mockResolvedValue({ status: "success", message: "Rótulo atualizado." });
    renderTable();
    await open("Marcar como conjunta ou compartilhada");

    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.queryByRole("checkbox", { name: "Ana" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bia" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Caio" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(relabelMock).toHaveBeenCalledTimes(1);
    });
    expect(sent().get("kind")).toBe("joint");
    expect(sent().getAll("memberIds")).toEqual(["m-bia", "m-caio"]);
  });

  it("starts from the kind and people the account has, and keeps them after an error", async () => {
    relabelMock.mockResolvedValue({ status: "error", message: "Não deu." });
    renderTable({
      label: "shared",
      kind: "shared",
      sharedSince: "2026-03-10",
      pickedMemberIds: ["m-bia"],
    });
    await open("Alterar compartilhamento");

    expect(screen.getByLabelText("Compartilhada desde")).not.toBeNull();
    expect(screen.getByRole("checkbox", { name: "Bia" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("checkbox", { name: "Caio" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByRole("alert");

    expect(sent().get("kind")).toBe("shared");
    expect(screen.getByRole("checkbox", { name: "Caio" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(relabelMock).toHaveBeenCalledTimes(2);
    });
    expect((relabelMock.mock.calls[1]?.[1] as FormData).getAll("memberIds")).toEqual([
      "m-bia",
      "m-caio",
    ]);
  });

  it("shows whoever holds a copy left out as already there", async () => {
    renderTable({ label: "shared", kind: "joint", heldCopyOwnerIds: ["user-2"] });
    await open("Alterar compartilhamento");

    const held = screen.getByRole("checkbox", { name: "Bia" });
    expect(held.getAttribute("aria-checked")).toBe("true");
    expect(held.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("AccountsTable card balances", () => {
  function balanceCell(account: Partial<HouseholdAccount>) {
    render(
      <AccountsTable
        accounts={[{ ...base, ...account }]}
        members={[]}
        viewerUserId="someone-else"
        timeZone="America/Sao_Paulo"
        now={NOW}
        analysisStart={null}
      />,
    );
    const cell = screen.getAllByRole("cell")[4];
    return cell?.textContent.replace(/\s/g, " ");
  }

  it("shows what a card owes as negative and names it the used limit", () => {
    expect(balanceCell({ type: "credit_card", balanceCentavos: 221_090 })).toBe(
      "-R$ 2.210,90Limite usado",
    );
    expect(screen.getByText("Limite usado").className).toContain("text-muted-foreground");
    expect(screen.getByText("Limite usado").className).toContain("text-[12px]");
    expect(screen.getByText("Limite usado").className).toContain("font-sans");
  });

  it("shows a settled card as zero, never as minus zero", () => {
    expect(balanceCell({ type: "credit_card", balanceCentavos: 0 })).toBe("R$ 0,00");
  });

  it("shows a card paid in excess as positive", () => {
    expect(balanceCell({ type: "credit_card", balanceCentavos: -5_000 })).toBe("R$ 50,00");
  });

  it.each(["checking", "savings", "investment"] as const)(
    "leaves a %s balance as stored",
    (type) => {
      expect(balanceCell({ type, balanceCentavos: 221_090 })).toBe("R$ 2.210,90");
    },
  );
});
