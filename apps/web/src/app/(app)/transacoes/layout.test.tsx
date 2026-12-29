// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readCategorizationWindowMock = vi.hoisted(() => vi.fn());
const listDismissalsMock = vi.hoisted(() => vi.fn());
const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/transacoes/regras",
}));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/audit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/audit")>()),
  recordFinancialDataAccess: recordFinancialDataAccessMock,
}));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/ledger/categorization-window", () => ({
  readCategorizationWindow: readCategorizationWindowMock,
}));
vi.mock("@/modules/ledger/dashboard-lines", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/ledger/dashboard-lines")>()),
  householdHasAccounts: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/modules/ledger/transaction-link-repository", () => ({
  createTransactionLinkRepository: () => ({ listDismissals: listDismissalsMock }),
}));

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import TransactionsLayout from "./layout";
import VinculosPage from "./vinculos/page";

function row(id: string, type: "debit" | "credit", amountCentavos: number) {
  return {
    id,
    accountId: "acc-1",
    accountName: "Conta",
    institutionName: "Banco",
    description: `LINHA ${id}`,
    date: "2026-09-10",
    occurredAt: null,
    amountCentavos,
    currency: "BRL",
    type,
    kind: null,
    categorization: null,
    internalTransfer: null,
    transferMark: null,
    link: null,
  };
}

const ROWS = [row("a", "debit", -4200), row("b", "credit", 4200), row("c", "debit", -100)];

async function renderLayout(children: React.ReactNode = <h1>Parte aberta</h1>) {
  render(await resolveServerTree(await TransactionsLayout({ children })));
}

const linkNames = () => screen.getAllByRole("link").map((link) => link.textContent);

beforeEach(() => {
  readCategorizationWindowMock.mockReset().mockResolvedValue({ rows: ROWS, history: [] });
  listDismissalsMock.mockReset().mockResolvedValue([]);
  recordFinancialDataAccessMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("Transações layout", () => {
  it("shows the pending counts in the section row without recording an access", async () => {
    await renderLayout();

    expect(screen.getByRole("navigation", { name: "Partes de Transações" })).not.toBeNull();
    expect(linkNames()).toEqual(["Todas", "Categorizar (3)", "Vínculos (1)", "Regras"]);
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("shows no count when there is nothing pending", async () => {
    readCategorizationWindowMock.mockResolvedValue({ rows: [], history: [] });

    await renderLayout();

    expect(linkNames()).toEqual(["Todas", "Categorizar", "Vínculos", "Regras"]);
  });

  it("keeps the row and the page when the counts cannot be read", async () => {
    readCategorizationWindowMock.mockRejectedValue(new Error("household-b"));

    await renderLayout();

    expect(linkNames()).toEqual(["Todas", "Categorizar", "Vínculos", "Regras"]);
    expect(screen.getByRole("heading", { name: "Parte aberta" })).not.toBeNull();
  });

  it("keeps the other count when only the link count cannot be read", async () => {
    listDismissalsMock.mockRejectedValue(new Error("household-b"));

    await renderLayout();

    expect(linkNames()).toEqual(["Todas", "Categorizar (3)", "Vínculos", "Regras"]);
  });

  it("leaves the Vínculos page as the one access recorded when it is open", async () => {
    await renderLayout(await VinculosPage());

    expect(screen.getByRole("heading", { name: "1 vínculo sugerido" })).not.toBeNull();
    expect(recordFinancialDataAccessMock).toHaveBeenCalledTimes(1);
    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(expect.anything(), "transactions");
  });
});
