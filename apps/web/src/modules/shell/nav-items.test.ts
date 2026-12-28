import { describe, expect, it } from "vitest";

import { isNavItemActive, NAV_ITEMS } from "./nav-items";
import { SECTIONS } from "./sections";

const activeAt = (pathname: string) =>
  NAV_ITEMS.filter((item) => isNavItemActive(item, pathname)).map((item) => item.id);

describe("menu", () => {
  it("has the four items, on every layout and the phone", () => {
    expect(NAV_ITEMS.map((item) => [item.label, item.href])).toEqual([
      ["Nosso banco", "/"],
      ["Finanças", "/financas"],
      ["Transações", "/transacoes"],
      ["Configurações", "/configuracoes"],
    ]);
  });

  it.each([
    ["/", "choice"],
    ["/bancos", "choice"],
    ["/bancos/itau", "choice"],
    ["/criterios", "choice"],
    ["/analises", "choice"],
    ["/financas", "finances"],
    ["/financas/contas", "finances"],
    ["/financas/reserva", "finances"],
    ["/conectar-banco", "finances"],
    ["/transacoes", "transactions"],
    ["/transacoes/categorizar", "transactions"],
    ["/transacoes/vinculos", "transactions"],
    ["/transacoes/regras", "transactions"],
    ["/configuracoes", "settings"],
    ["/configuracoes/ia", "settings"],
  ])("marks one item on %s", (pathname, id) => {
    expect(activeAt(pathname)).toEqual([id]);
  });

  it.each(
    Object.entries(SECTIONS).flatMap(([id, section]) =>
      section.parts.map((part) => [part.href, id] as const),
    ),
  )("marks only its own item on the part %s", (href, id) => {
    expect(activeAt(href)).toEqual([id]);
  });

  it.each(["/bancosa", "/financasx", "/transacoesx", "/como-usar", "/configuracoesx"])(
    "marks nothing on %s",
    (pathname) => {
      expect(activeAt(pathname)).toEqual([]);
    },
  );
});
