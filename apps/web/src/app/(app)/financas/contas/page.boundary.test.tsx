// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/sync", async (importOriginal) => ({
  AccountsErrorBoundary: (await importOriginal<typeof import("@/modules/sync")>())
    .AccountsErrorBoundary,
  AccountsSection: () => <p>contas</p>,
  getAccountsSectionProps: vi.fn().mockRejectedValue(new Error("read failed")),
}));

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import AccountsPage from "./page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Contas page", () => {
  it("fails inside the section, offering to try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(await resolveServerTree(await AccountsPage()));

    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
  });
});
