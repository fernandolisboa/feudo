// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const pathnameMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: pathnameMock }));

import { SectionTabs } from "./section-tabs";

afterEach(() => {
  cleanup();
});

describe("SectionTabs", () => {
  it("is a named navigation of links, one per part", () => {
    pathnameMock.mockReturnValue("/financas");
    render(<SectionTabs section="finances" />);

    const nav = screen.getByRole("navigation", { name: "Partes de Finanças" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Visão geral", "/financas"],
      ["Contas", "/financas/contas"],
      ["Reserva", "/financas/reserva"],
    ]);
  });

  it("marks only the part of a sub-page as current", () => {
    pathnameMock.mockReturnValue("/bancos/itau");
    render(<SectionTabs section="choice" />);

    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Bancos"]);
  });

  it("carries the overview tour's target on the Contas link", () => {
    pathnameMock.mockReturnValue("/financas");
    render(<SectionTabs section="finances" />);

    expect(screen.getByRole("link", { name: "Contas" }).getAttribute("data-tour")).toBe(
      "overview.accounts",
    );
  });
});
