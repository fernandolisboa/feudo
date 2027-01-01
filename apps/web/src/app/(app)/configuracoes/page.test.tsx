// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPeoplePagePropsMock = vi.hoisted(() => vi.fn());
const getAnalysisStartPropsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", async (importOriginal) => ({
  t: (await importOriginal<typeof import("@/modules/households")>()).t,
  PeopleErrorBoundary: (await importOriginal<typeof import("@/modules/households")>())
    .PeopleErrorBoundary,
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
  getPeoplePageProps: getPeoplePagePropsMock,
  getAnalysisStartProps: getAnalysisStartPropsMock,
  AnalysisStartForm: ({ householdId }: { householdId: string }) => (
    <p data-household={householdId}>data dos cálculos</p>
  ),
  InviteMemberDialog: () => <button type="button">Convidar</button>,
  MembersTable: () => <p>Ana e Bia</p>,
  PendingInvitationsTable: ({ householdId }: { householdId: string }) => (
    <p data-household={householdId}>convite pendente</p>
  ),
}));
vi.mock("@/modules/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/shell")>()),
}));

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import PeoplePage from "./page";

const PROPS = {
  members: [],
  viewerRole: "owner",
  canManage: true,
  invitations: [],
  timeZone: "America/Sao_Paulo",
  householdId: "h-1",
  householdName: "Casa",
  restorableUntil: "10/10/2026",
};

async function renderPage() {
  return render(await resolveServerTree(await PeoplePage()));
}

beforeEach(() => {
  getPeoplePagePropsMock.mockReset().mockResolvedValue(PROPS);
  getAnalysisStartPropsMock.mockReset().mockResolvedValue({
    householdId: "h-1",
    analysisStart: null,
    todayIso: "2026-05-01",
    canManage: true,
  });
});

afterEach(() => {
  cleanup();
});

describe("Pessoas page", () => {
  it("shows members and pending invites under Configurações", async () => {
    await renderPage();

    expect(screen.getByText("Configurações")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Quem divide a casa");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Membros",
      "Convites pendentes",
      "Início dos cálculos da casa",
    ]);
    expect(screen.getByText("data dos cálculos").dataset.household).toBe("h-1");
    expect(screen.getByText("Ana e Bia")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("convite pendente").dataset.household).toBe("h-1");
  });

  it("has no invite button and no pending invites for someone who cannot manage", async () => {
    getPeoplePagePropsMock.mockResolvedValue({ ...PROPS, viewerRole: "member", canManage: false });

    await renderPage();

    expect(screen.queryByRole("button", { name: "Convidar" })).toBeNull();
    expect(screen.queryByText("convite pendente")).toBeNull();
  });

  it("keeps the members when reading the start of calculations fails", async () => {
    getAnalysisStartPropsMock.mockRejectedValue(new Error("read failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await renderPage();

    expect(screen.getByText("Ana e Bia")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
    vi.restoreAllMocks();
  });

  it("keeps the title and offers to try again when the read fails", async () => {
    getPeoplePagePropsMock.mockRejectedValue(new Error("read failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await renderPage();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Quem divide a casa");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
    vi.restoreAllMocks();
  });
});
