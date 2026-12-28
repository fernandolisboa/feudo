// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getGuidedCategorizationPropsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/analysis", () => ({
  readAiCategorySuggestions: vi.fn(),
  getSuggestCategoriesButtonProps: vi.fn(),
  SuggestCategoriesButton: () => <p>Sugerir categorias com IA</p>,
}));
vi.mock("@/modules/ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/ledger")>();
  return {
    ...actual,
    getGuidedCategorizationProps: getGuidedCategorizationPropsMock,
    GuidedCategorizationView: () => <h1>Categorizar aqui</h1>,
  };
});

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import CategorizarPage from "./page";

const originalConsoleError = console.error;

beforeEach(() => {
  getGuidedCategorizationPropsMock.mockReset();
  console.error = () => {};
});

afterEach(() => {
  console.error = originalConsoleError;
  cleanup();
});

describe("CategorizarPage", () => {
  it("renders guided categorization alone, with no tabs of its own", async () => {
    getGuidedCategorizationPropsMock.mockResolvedValue({});

    render(await resolveServerTree(await CategorizarPage()));

    expect(screen.getByRole("heading", { name: "Categorizar aqui" })).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows the error notice with a retry when the read fails", async () => {
    getGuidedCategorizationPropsMock.mockRejectedValue(new Error("household-b"));

    const { container } = render(await resolveServerTree(await CategorizarPage()));

    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
    expect(container.textContent).not.toContain("household-b");
  });
});
