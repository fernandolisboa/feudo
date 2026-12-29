// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import NotFound, { metadata } from "./not-found";

afterEach(() => {
  cleanup();
});

describe("NotFound", () => {
  it("names the page in the tab title", () => {
    expect(metadata.title).toBe("Página não encontrada · Feudo");
  });

  it("renders the pt-BR not-found page with a link to Visão geral", () => {
    render(<NotFound />);

    expect(screen.getByRole("heading", { name: "Página não encontrada" })).not.toBeNull();
    expect(screen.getByRole("link", { name: "Ir para Nosso banco" }).getAttribute("href")).toBe(
      "/",
    );
  });
});
