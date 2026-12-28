import { describe, expect, it } from "vitest";

import { ROUTES } from "@/lib/routes";

import { activePartOf, SECTIONS } from "./sections";

const parts = (id: keyof typeof SECTIONS) =>
  SECTIONS[id].parts.map((part) => [part.label, part.href]);

describe("SECTIONS", () => {
  it("lists the parts of each menu item that has them", () => {
    expect(parts("choice")).toEqual([
      ["Indicação", "/"],
      ["Bancos", "/bancos"],
      ["Critérios", "/criterios"],
      ["Análises", "/analises"],
    ]);
    expect(parts("finances")).toEqual([
      ["Visão geral", "/financas"],
      ["Contas", "/financas/contas"],
      ["Reserva", "/financas/reserva"],
    ]);
    expect(parts("transactions")).toEqual([
      ["Todas", "/transacoes"],
      ["Categorizar", "/transacoes/categorizar"],
      ["Vínculos", "/transacoes/vinculos"],
      ["Regras", "/transacoes/regras"],
    ]);
    expect(parts("settings")).toEqual([
      ["Pessoas", "/configuracoes"],
      ["Preferências", "/configuracoes/preferencias"],
      ["IA", "/configuracoes/ia"],
      ["Privacidade", "/configuracoes/privacidade"],
    ]);
  });

  it("points the overview tour at the Contas link", () => {
    expect(SECTIONS.finances.parts.find((part) => part.href === ROUTES.accounts)?.tourTarget).toBe(
      "overview.accounts",
    );
  });

  it.each([
    ["choice", "/", "Indicação"],
    ["choice", "/bancos", "Bancos"],
    ["choice", "/bancos/itau", "Bancos"],
    ["choice", "/analises", "Análises"],
    ["finances", "/financas", "Visão geral"],
    ["finances", "/financas/contas", "Contas"],
    ["finances", "/financas/reserva", "Reserva"],
    ["transactions", "/transacoes", "Todas"],
    ["transactions", "/transacoes/categorizar", "Categorizar"],
    ["transactions", "/transacoes/vinculos", "Vínculos"],
    ["transactions", "/transacoes/regras", "Regras"],
    ["settings", "/configuracoes", "Pessoas"],
    ["settings", "/configuracoes/ia", "IA"],
  ] as const)("marks one part of %s on %s", (section, pathname, label) => {
    expect(activePartOf(SECTIONS[section].parts, pathname)?.label).toBe(label);
  });

  it("marks nothing on an address that is not one of the parts", () => {
    expect(activePartOf(SECTIONS.finances.parts, "/financasx")).toBeUndefined();
  });
});
