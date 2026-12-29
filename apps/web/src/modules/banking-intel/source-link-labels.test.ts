import { describe, expect, it } from "vitest";

import { BANK_PROFILES } from "./bank-profiles";
import { sourceLinkLabels } from "./source-link-labels";

const label = (url: string): string => sourceLinkLabels([url])[0] ?? "";

describe("sourceLinkLabels", () => {
  it.each([
    ["https://www.bb.com.br/", "bb.com.br"],
    ["https://blog.inter.co/limite-pix/", "blog.inter.co · limite pix"],
    [
      "https://www.caixa.gov.br/seguranca/biometria/Paginas/default.aspx",
      "caixa.gov.br · biometria",
    ],
    ["https://banco.bradesco/html/prime/tarifas/index.shtm", "banco.bradesco · tarifas"],
    [
      "https://www.reclameaqui.com.br/xp-investimentos/transacao-cancelada_uXC78jZIN1vlta5r/",
      "reclameaqui.com.br · transacao cancelada",
    ],
    [
      "https://www.reclameaqui.com.br/bradesco/nao-consigo-alterar__e0UoOai7-Fp93PF/",
      "reclameaqui.com.br · nao consigo alterar",
    ],
    [
      "https://comunidade.nubank.com.br/novidades/post/transacoes-noturnas-4QKoa2N4jHuTsn3",
      "comunidade.nubank.com.br · transacoes noturnas",
    ],
    [
      "https://cms.santander.com.br/a/25-11-07_143048_condicoes-gerais-nov25.pdf",
      "cms.santander.com.br · condicoes gerais nov25 (PDF)",
    ],
    [
      "https://www.sicoob.com.br/documents/1/2/Tarifas+Cart%C3%A3o+de+Cr%C3%A9dito.pdf/f4e32358-1267-c06c-cc00-4a6f9b89513b?t=1",
      "sicoob.com.br · Tarifas Cartão de Crédito (PDF)",
    ],
    [
      "https://meajuda.picpay.com/hc/pt-br/articles/360047120971-Quais-as-vantagens",
      "meajuda.picpay.com · Quais as vantagens",
    ],
    [
      "https://www.sicoob.com.br/web/sicoob/contas-voce/-/asset_publisher/LMoNGCDcFEXS/content/id/1164397",
      "sicoob.com.br · contas voce",
    ],
    ["https://www.bcb.gov.br/fis/tarifas/htms/00360305.asp?frame=1", "bcb.gov.br · tarifas"],
    ["https://altarendablog.com.br/2026/01/28", "altarendablog.com.br"],
    [
      "https://apps.apple.com/br/app/banco-ita%C3%BA-conta/id474505665",
      "App Store · banco itaú conta",
    ],
    ["https://play.google.com/store/apps/details?id=com.picpay&hl=en_US", "Google Play"],
    [
      "https://play.google.com/store/apps/developer?id=Sicoob+Confedera%C3%A7%C3%A3o",
      "Google Play · Sicoob Confederação",
    ],
  ])("names %s", (url, expected) => {
    expect(label(url)).toBe(expected);
  });

  it("keeps a malformed encoding instead of failing", () => {
    expect(label("https://banco.com.br/taxa-100%-do-cdi%C3")).toBe(
      "banco.com.br · taxa 100% do cdi%C3",
    );
  });

  it("cuts a long page name at a word", () => {
    const name = label(`https://banco.com.br/${"palavra-".repeat(12)}`);

    expect(name).toBe(`banco.com.br · ${"palavra ".repeat(7).trim()}…`);
  });

  it("tells two Google Play apps in one list apart by their package", () => {
    expect(
      sourceLinkLabels([
        "https://play.google.com/store/apps/details?id=com.picpay",
        "https://play.google.com/store/apps/details?id=com.picpay.business",
      ]),
    ).toEqual(["Google Play · picpay", "Google Play · picpay business"]);
  });

  it("numbers the names that still repeat", () => {
    expect(
      sourceLinkLabels([
        "https://www.banco.com.br/tarifas/",
        "https://banco.com.br/ajuda/portabilidade",
        "https://banco.com.br/tarifas.asp?tipo=conta",
        "https://outro.com.br/pagina",
      ]),
    ).toEqual([
      "banco.com.br · tarifas (1)",
      "banco.com.br · portabilidade",
      "banco.com.br · tarifas (2)",
      "outro.com.br · pagina",
    ]);
  });

  it("gives every cited source a distinct, readable name within its list", () => {
    const lists = BANK_PROFILES.flatMap((profile) => [
      ...Object.values(profile.criteria).map((entry) => entry.citations ?? []),
      ...Object.values(profile.accountTypes).map((entry) => entry.citations ?? []),
      profile.pricing?.citations ?? [],
    ]);

    for (const citations of lists) {
      const labels = sourceLinkLabels(citations.map((citation) => citation.url));
      expect(new Set(labels).size).toBe(labels.length);
      for (const name of labels) {
        expect(name).not.toMatch(/default\.aspx|index\./i);
      }
    }
  });
});
