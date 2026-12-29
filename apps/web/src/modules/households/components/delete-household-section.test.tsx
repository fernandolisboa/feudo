// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ requestHouseholdDeletionAction: vi.fn() }));

import { DeleteHouseholdSection } from "./delete-household-section";

afterEach(() => {
  cleanup();
});

describe("DeleteHouseholdSection", () => {
  it("says it briefly, and names both places a restore can be made from", async () => {
    render(
      <DeleteHouseholdSection
        householdId="h-1"
        householdName="Casa"
        restorableUntil="10/10/2026"
      />,
    );

    expect(
      screen.getByText(
        "A casa some para todos na hora. Você tem 7 dias para restaurá-la; depois disso, tudo o que é dela é apagado. As conexões bancárias continuam com quem as fez.",
      ),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Excluir casa" }));

    expect(
      await screen.findByText(
        "Todos os membros perdem o acesso agora, e os convites pendentes são cancelados. Até 10/10/2026, você pode restaurá-la em Configurações, na parte Privacidade, ou na tela de criar casa; depois disso, ela é apagada de vez.",
      ),
    ).not.toBeNull();
  });
});
