// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getAnalysisStartPropsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", async (importOriginal) => ({
  t: (await importOriginal<typeof import("@/modules/households")>()).t,
  PeopleErrorBoundary: (await importOriginal<typeof import("@/modules/households")>())
    .PeopleErrorBoundary,
  getAnalysisStartProps: getAnalysisStartPropsMock,
  AnalysisStartForm: ({ householdId }: { householdId: string }) => (
    <p data-household={householdId}>data dos cálculos</p>
  ),
  requireHouseholdSession: vi
    .fn()
    .mockResolvedValue({ userId: "user-1", householdId: "h-1", theme: "caderno" }),
}));
vi.mock("@/modules/notifications", () => ({
  getPushNotificationsSectionProps: () => ({}),
  PushNotificationsSection: () => <p>Notificações</p>,
}));
vi.mock("@/modules/shell", async (importOriginal) => ({
  t: (await importOriginal<typeof import("@/modules/shell")>()).t,
  getTourState: vi.fn().mockResolvedValue({ autoStart: true, seenVersions: {} }),
  TourPreferencesForm: () => <p>Mostrar tutoriais automaticamente</p>,
}));
vi.mock("@/modules/theme", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/theme")>();
  return {
    t: actual.t,
    resolveTheme: actual.resolveTheme,
    resolveShellLayout: actual.resolveShellLayout,
    ThemeSelectForm: () => <p>Tema</p>,
    LayoutSelectForm: () => <p>Layout</p>,
  };
});

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import PreferencesPage from "./page";

beforeEach(() => {
  getAnalysisStartPropsMock.mockReset().mockResolvedValue({
    householdId: "h-1",
    analysisStart: null,
    todayIso: "2026-05-01",
    canManage: true,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Preferências page", () => {
  it("shows theme, layout, tutorials and notifications, with no tabs", async () => {
    render(await resolveServerTree(await PreferencesPage()));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("O Feudo do seu jeito");
    for (const text of ["Tema", "Layout", "Mostrar tutoriais automaticamente", "Notificações"]) {
      expect(screen.getByText(text)).not.toBeNull();
    }
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("ends with the household's start of calculations, in its own section", async () => {
    render(await resolveServerTree(await PreferencesPage()));

    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.at(-1)?.textContent).toBe("Início dos cálculos da casa");
    expect(screen.getByText("data dos cálculos").dataset.household).toBe("h-1");
  });

  it("keeps the rest of the page when reading the start fails", async () => {
    getAnalysisStartPropsMock.mockRejectedValue(new Error("read failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(await resolveServerTree(await PreferencesPage()));

    expect(screen.getByText("Tema")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
  });
});
