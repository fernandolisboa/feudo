// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi
    .fn()
    .mockResolvedValue({ userId: "user-1", householdId: "h-1", theme: "caderno" }),
}));
vi.mock("@/modules/notifications", () => ({
  getPushNotificationsSectionProps: () => ({}),
  PushNotificationsSection: () => <p>Notificações</p>,
}));
vi.mock("@/modules/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/shell")>()),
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

afterEach(() => {
  cleanup();
});

describe("Preferências page", () => {
  it("shows theme, layout, tutorials and notifications, with no tabs", async () => {
    render(await resolveServerTree(await PreferencesPage()));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("O Feudo do seu jeito");
    for (const text of ["Tema", "Layout", "Mostrar tutoriais automaticamente", "Notificações"]) {
      expect(screen.getByText(text)).not.toBeNull();
    }
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Início dos cálculos da casa")).toBeNull();
  });
});
