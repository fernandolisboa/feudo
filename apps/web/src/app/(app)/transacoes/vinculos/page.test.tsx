// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getLinkSuggestionsPropsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/ledger")>();
  return { ...actual, getLinkSuggestionsProps: getLinkSuggestionsPropsMock };
});

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import VinculosPage from "./page";

const originalConsoleError = console.error;

beforeEach(() => {
  getLinkSuggestionsPropsMock.mockReset();
  console.error = () => {};
});

afterEach(() => {
  console.error = originalConsoleError;
  cleanup();
});

describe("VinculosPage", () => {
  it("renders the suggestions under the Transações overline", async () => {
    getLinkSuggestionsPropsMock.mockResolvedValue({
      items: [],
      pendingCount: 0,
      hasAccounts: true,
    });

    render(await resolveServerTree(await VinculosPage()));

    expect(screen.getByText("Transações")).not.toBeNull();
    expect(
      screen.getByRole("heading", { name: "Nenhum vínculo sugerido no momento" }),
    ).not.toBeNull();
  });

  it("shows its own error notice with a retry when the read fails", async () => {
    getLinkSuggestionsPropsMock.mockRejectedValue(new Error("household-b"));

    const { container } = render(await resolveServerTree(await VinculosPage()));

    expect(screen.getByText(/Não deu para carregar as sugestões de vínculo agora/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).not.toBeNull();
    expect(container.textContent).not.toContain("household-b");
  });
});
