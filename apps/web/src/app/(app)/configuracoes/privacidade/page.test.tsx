// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPendingHouseholdDeletionsMock = vi.hoisted(() => vi.fn());
const getHouseholdDeletionNoticesMock = vi.hoisted(() => vi.fn());
const getHouseholdDeletionPropsMock = vi.hoisted(() => vi.fn());
const getDeleteAccountSectionPropsMock = vi.hoisted(() => vi.fn());
const getArcaConnectionViewMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
  getPendingHouseholdDeletions: getPendingHouseholdDeletionsMock,
  PendingHouseholdDeletions: () => <p>Casa da praia</p>,
  getHouseholdDeletionNotices: getHouseholdDeletionNoticesMock,
  HouseholdDeletionNotices: ({ notices }: { notices: { id: string }[] }) => (
    <p>notices: {notices.map((notice) => notice.id).join(",")}</p>
  ),
  getHouseholdDeletionProps: getHouseholdDeletionPropsMock,
  DeleteHouseholdSection: () => <button type="button">Excluir casa</button>,
}));
vi.mock("@/modules/audit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/audit")>()),
  RecentAccessErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
  getRecentAccessPageProps: vi.fn().mockResolvedValue([]),
  RecentAccessTable: () => <p>acessos recentes</p>,
}));
vi.mock("@/modules/privacy", async (importOriginal) => ({
  t: (await importOriginal<typeof import("@/modules/privacy")>()).t,
  PrivacySectionErrorBoundary: (await importOriginal<typeof import("@/modules/privacy")>())
    .PrivacySectionErrorBoundary,
  getDeleteAccountSectionProps: getDeleteAccountSectionPropsMock,
  DeleteAccountSection: () => <button type="button">Excluir meu cadastro</button>,
  getArcaConnectionView: getArcaConnectionViewMock,
  ArcaConnectionSection: () => <p>conexão com o app</p>,
  ArcaSummarySection: ({ limitReached }: { limitReached: boolean }) => (
    <button type="button" data-limit={String(limitReached)}>
      Baixar resumo para o Arca
    </button>
  ),
  ExportDataSection: ({ limitReached, from }: { limitReached: boolean; from: string }) => (
    <button type="button" data-from={from} data-limit={String(limitReached)}>
      Baixar meus dados
    </button>
  ),
}));
vi.mock("@/modules/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/shell")>()),
}));

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import PrivacyPage from "./page";

const originalConsoleError = console.error;

async function renderPage(searchParams: { exportacao?: string; resumo?: string } = {}) {
  return render(
    await resolveServerTree(await PrivacyPage({ searchParams: Promise.resolve(searchParams) })),
  );
}

const sectionTitles = () =>
  screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

beforeEach(() => {
  getPendingHouseholdDeletionsMock.mockReset().mockResolvedValue([]);
  getHouseholdDeletionNoticesMock.mockReset().mockResolvedValue([]);
  getHouseholdDeletionPropsMock.mockReset().mockResolvedValue({ householdName: "Casa" });
  getDeleteAccountSectionPropsMock.mockReset().mockResolvedValue({});
  getArcaConnectionViewMock.mockReset().mockResolvedValue(null);
  console.error = () => {};
});

afterEach(() => {
  console.error = originalConsoleError;
  cleanup();
});

describe("Privacidade page", () => {
  it("lists every section, with the destructive ones last", async () => {
    getPendingHouseholdDeletionsMock.mockResolvedValue([{ id: "h-2" }]);

    await renderPage();

    expect(sectionTitles()).toEqual([
      "Casas em exclusão",
      "Seus acessos recentes",
      "Seus dados",
      "Resumo para o Arca",
      "Conexão com o Arca",
      "Excluir a casa",
      "Excluir seu cadastro",
    ]);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("shows a member the deleted household before every section", async () => {
    getHouseholdDeletionNoticesMock.mockResolvedValue([{ id: "h-9" }]);

    await renderPage();

    const notices = screen.getByText("notices: h-9");
    const [firstSection] = screen.getAllByRole("heading", { level: 2 });
    expect(firstSection && notices.compareDocumentPosition(firstSection)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("offers no household deletion to someone who is not the owner", async () => {
    getHouseholdDeletionPropsMock.mockResolvedValue(null);

    await renderPage();

    expect(screen.queryByRole("button", { name: "Excluir casa" })).toBeNull();
    expect(sectionTitles()).not.toContain("Excluir a casa");
  });

  it("exports from this page and says when the rate limit refused it", async () => {
    await renderPage({ exportacao: "limite" });

    const button = screen.getByRole("button", { name: "Baixar meus dados" });
    expect(button.dataset.from).toBe("/configuracoes/privacidade");
    expect(button.dataset.limit).toBe("true");
  });

  it("says when the summary for Arca hit its limit, apart from the export's", async () => {
    await renderPage({ resumo: "limite" });

    expect(screen.getByRole("button", { name: "Baixar resumo para o Arca" }).dataset.limit).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Baixar meus dados" }).dataset.limit).toBe("false");
  });

  it.each([
    ["account deletion", getDeleteAccountSectionPropsMock],
    ["pending household deletions", getPendingHouseholdDeletionsMock],
    ["household deletion", getHouseholdDeletionPropsMock],
    ["household deletion notices", getHouseholdDeletionNoticesMock],
    ["Arca connection", getArcaConnectionViewMock],
  ])("keeps the rest of the page usable when the %s read fails", async (_name, read) => {
    read.mockRejectedValue(new Error("household-b"));

    const { container } = await renderPage();

    expect(screen.getByText(/Não deu para carregar esta parte agora/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Baixar meus dados" })).not.toBeNull();
    expect(screen.getByText("acessos recentes")).not.toBeNull();
    expect(container.textContent).not.toContain("household-b");
  });
});
