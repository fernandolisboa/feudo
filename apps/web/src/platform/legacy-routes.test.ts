import { describe, expect, it } from "vitest";

import { legacyRedirectPath } from "./legacy-routes";

const at = (path: string) => legacyRedirectPath(new URL(`https://feudo.filx.app${path}`));

const TABLE: [string, string][] = [
  ["/visao-geral", "/financas"],
  ["/visao-geral?mes=2026-08", "/financas?mes=2026-08"],
  ["/visao-geral?aba=resumo&mes=2026-08", "/financas?mes=2026-08"],
  ["/visao-geral?aba=contas&mes=2026-08", "/financas/contas"],
  ["/visao-geral?aba=leitura&mes=2026-08", "/analises"],
  ["/?mes=2026-08", "/financas?mes=2026-08"],
  ["/?aba=contas", "/financas/contas"],
  ["/?aba=leitura", "/analises"],
  ["/?aba=resumo", "/financas"],
  ["/reserva", "/financas/reserva"],
  ["/reserva?aba=onde-guardar", "/financas/reserva"],
  ["/reserva?aba=contas", "/financas/reserva"],
  ["/reserva?aba=leitura", "/analises"],
  ["/bancos?aba=pesos", "/criterios"],
  ["/bancos?aba=tipos-de-conta", "/criterios"],
  ["/bancos?aba=todos", "/bancos"],
  ["/bancos?aba=candidatos", "/bancos"],
  ["/casa", "/configuracoes"],
  ["/casa?aba=pessoas", "/configuracoes"],
  ["/casa?aba=analista", "/configuracoes/ia"],
  ["/casa?aba=acessos", "/configuracoes/privacidade"],
  ["/casa?aba=excluir", "/configuracoes/privacidade"],
  ["/preferencias", "/configuracoes/preferencias"],
  ["/preferencias?aba=geral", "/configuracoes/preferencias"],
  ["/preferencias?aba=dados", "/configuracoes/privacidade"],
  ["/preferencias?exportacao=limite", "/configuracoes/privacidade?exportacao=limite"],
  ["/preferencias?aba=geral&exportacao=limite", "/configuracoes/privacidade?exportacao=limite"],
  ["/categorizar", "/transacoes/categorizar"],
  ["/categorizar?aba=categorias", "/transacoes/categorizar"],
  ["/categorizar?aba=vinculos", "/transacoes/vinculos"],
  ["/categorizar?aba=vinculos&utm=a", "/transacoes/vinculos?utm=a"],
  ["/categorias", "/transacoes/regras"],
  ["/categorias?aba=xyz&utm=a", "/transacoes/regras?utm=a"],
];

describe("legacyRedirectPath", () => {
  it.each(TABLE)("sends %s to %s", (from, to) => {
    expect(at(from)).toBe(to);
  });

  it.each(TABLE)("does not redirect the target of %s again", (_from, to) => {
    expect(at(to)).toBeNull();
  });

  it.each([
    "/visao-geral/",
    "/reserva/",
    "/casa/",
    "/preferencias/",
    "/categorizar/",
    "/categorias/",
  ])("takes the trailing slash of %s", (from) => {
    expect(at(from)).toBe(at(from.slice(0, -1)));
    expect(at(from)).not.toBeNull();
  });

  it.each([
    ["/visao-geral?aba=xyz&mes=2026-08", "/financas?mes=2026-08"],
    ["/reserva?aba=xyz", "/financas/reserva"],
    ["/bancos?aba=xyz", "/bancos"],
    ["/casa?aba=xyz", "/configuracoes"],
    ["/preferencias?aba=xyz", "/configuracoes/preferencias"],
    ["/categorizar?aba=xyz", "/transacoes/categorizar"],
  ])("treats an unknown tab in %s as none", (from, to) => {
    expect(at(from)).toBe(to);
  });

  it.each([
    ["/casa?utm=a&utm=b&aba=analista", "/configuracoes/ia?utm=a&utm=b"],
    ["/visao-geral?aba=contas&aba=leitura", "/financas/contas"],
    ["/bancos?aba=pesos&aba=todos&x=1", "/criterios?x=1"],
  ])("keeps repeated parameters and reads the first tab in %s", (from, to) => {
    expect(at(from)).toBe(to);
  });

  it.each([
    "/",
    "/?utm=a",
    "/bancos",
    "/bancos/",
    "/bancos/itau",
    "/bancos/itau?aba=pesos",
    "/transacoes?mes=2026-08",
    "/transacoes/categorizar?aba=vinculos",
    "/api/export?aba=dados",
    "/api/casa",
    "/casamento",
    "//casa",
    "//evil.test/casa",
    "/nada-aqui?mes=2026-08",
  ])("leaves %s alone", (path) => {
    expect(at(path)).toBeNull();
  });
});
