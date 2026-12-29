// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { t } from "../strings";
import { ArcaSummarySection } from "./arca-summary-section";

afterEach(() => {
  cleanup();
});

describe("ArcaSummarySection", () => {
  it("posts to the summary download", () => {
    const { container } = render(<ArcaSummarySection limitReached={false} />);

    const button = screen.getByRole("button", { name: t.arcaSummary.action });
    const form = button.closest("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe("/api/export/arca");
    expect(container.textContent).not.toContain(t.arcaSummary.limitReached);
  });

  it("says when the daily limit refused the download", () => {
    const { container } = render(<ArcaSummarySection limitReached />);

    expect(container.textContent).toContain(t.arcaSummary.limitReached);
  });

  it("says in one short paragraph what the file carries", () => {
    const { container } = render(<ArcaSummarySection limitReached={false} />);

    expect(container.querySelector("p")?.textContent).toBe(
      "Um arquivo JSON para abrir no Arca, aplicativo separado para planejar uma mudança de país. Leva os saldos das suas contas e investimentos nesta casa, com nome e banco, e sua renda média mensal por tipo. Uma conta conjunta vai inteira, com o que outra pessoa depositou. Transações, CPF e contas de outros membros ficam de fora. Até 10 downloads a cada 24 horas. Política de privacidade",
    );
  });
});
