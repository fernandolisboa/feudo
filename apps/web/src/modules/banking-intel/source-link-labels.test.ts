import { describe, expect, it } from "vitest";

import { BANK_PROFILES } from "./bank-profiles";
import { sourceLinkLabels } from "./source-link-labels";

const labels = (urls: readonly string[]): string[] =>
  sourceLinkLabels(urls.map((url) => ({ url })));
const label = (url: string): string => labels([url])[0] ?? "";

describe("sourceLinkLabels", () => {
  it.each([
    ["https://www.bb.com.br/", "bb.com.br · página inicial"],
    ["https://blog.inter.co/limite-pix/", "blog.inter.co · limite pix"],
    [
      "https://www.caixa.gov.br/seguranca/biometria/Paginas/default.aspx",
      "caixa.gov.br · biometria",
    ],
    ["https://banco.bradesco/html/prime/tarifas/index.shtm", "banco.bradesco · prime tarifas"],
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
      "sicoob.com.br · contas voce 1164397",
    ],
    [
      "https://www.bcb.gov.br/fis/tarifas/htms/00360305.asp?frame=1",
      "bcb.gov.br · tarifas informadas ao Banco Central",
    ],
    ["https://altarendablog.com.br/2026/01/28", "altarendablog.com.br · publicação de 28/01/2026"],
    ["https://altarendablog.com.br/2025/09/06/pix-fora/", "altarendablog.com.br · pix fora"],
    ["https://dol.com.br/noticias/brasil/946160", "dol.com.br · brasil 946160"],
    [
      "https://www.portaldecamaqua.com.br/noticias/100635",
      "portaldecamaqua.com.br · noticias 100635",
    ],
    [
      "https://www.consumidor.gov.br/pages/empresa/20150204000053619/perfil",
      "consumidor.gov.br · perfil 20150204000053619",
    ],
    [
      "https://banco.com.br/html/prime/produtos-servicos/tarifas/index.shtm",
      "banco.com.br · prime tarifas",
    ],
    ["https://banco.com.br/empresas/contas/mei/", "banco.com.br · empresas mei"],
    ["https://banco.com.br/select/conta/", "banco.com.br · select conta"],
    ["https://banco.com.br/emps", "banco.com.br · emps"],
    ["https://banco.com.br/pt-br/pj/pix", "banco.com.br · pj pix"],
    ["https://banco.com.br/services/api/faq", "banco.com.br · faq"],
    [
      "https://banco.com.br/hc/pt-br/categories/5633097296019-Investimentos",
      "banco.com.br · Investimentos",
    ],
    ["https://banco.com.br/pix/perguntas-frequentes/", "banco.com.br · pix perguntas frequentes"],
    [
      "https://banco.com.br/banco-do-brasil/reclamacao_TLgLytNhTsv-rGtX/",
      "banco.com.br · banco do brasil reclamacao",
    ],
    [
      "https://apps.apple.com/br/app/banco-ita%C3%BA-conta/id474505665",
      "App Store · banco itaú conta",
    ],
    [
      "https://apps.apple.com/br/app/banco-conta-cart%C3%A3o-e/id1",
      "App Store · banco conta cartão",
    ],
    ["https://apps.apple.com/br/app/inter-cart%C3%A3o-e-pix/id2", "App Store · inter cartão e pix"],
    [
      "https://play.google.com/store/apps/details?id=com.picpay&hl=en_US",
      "Google Play · página do aplicativo",
    ],
    [
      "https://play.google.com/store/apps/developer?id=Sicoob+Confedera%C3%A7%C3%A3o",
      "Google Play · Sicoob Confederação",
    ],
  ])("names %s", (url, expected) => {
    expect(label(url)).toBe(expected);
  });

  it.each([
    ["https://a.b/%F0%9F%98%80/pix", "a.b · pix"],
    ["https://a.b/%F0%9F%98%80/123456", "a.b"],
    ["https://a.b/2026/13/01", "a.b"],
    ["https://a.b/2026/00/10", "a.b"],
    ["https://a.b/2026/12/32", "a.b"],
    ["https://a.b/2026/12/00", "a.b"],
    ["https://a.b/2026/12/31", "a.b · publicação de 31/12/2026"],
  ])("names %s without stray spaces or impossible dates", (url, expected) => {
    expect(label(url)).toBe(expected);
  });

  it.each(["e", "de"])("does not end a cut name on a dangling %s", (connector) => {
    const words = `${"palavra-".repeat(6)}${"x".repeat(connector === "e" ? 9 : 8)}`;
    const name = label(`https://banco.com.br/${words}-${connector}-continuacao`);

    expect(name).toBe(`banco.com.br · ${words.replaceAll("-", " ")}…`);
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
      labels([
        "https://play.google.com/store/apps/details?id=com.picpay",
        "https://play.google.com/store/apps/details?id=com.picpay.business",
      ]),
    ).toEqual(["Google Play · picpay", "Google Play · picpay business"]);
  });

  it("numbers the names that still repeat", () => {
    expect(
      labels([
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

  it("prefers the page title recorded with the source", () => {
    expect(
      sourceLinkLabels([
        { url: "https://www.banco.com.br/noticias/100635", titlePtBr: "App fora do ar" },
      ]),
    ).toEqual(["banco.com.br · App fora do ar"]);
  });

  it("gives every cited source a distinct, readable name within its list", () => {
    const lists = BANK_PROFILES.flatMap((profile) => [
      ...Object.values(profile.criteria).map((entry) => entry.citations ?? []),
      ...Object.values(profile.accountTypes).map((entry) => entry.citations ?? []),
      profile.pricing?.citations ?? [],
    ]);

    for (const citations of lists) {
      const labels = sourceLinkLabels(citations);
      expect(new Set(labels).size).toBe(labels.length);
      for (const name of labels) {
        expect(name).not.toMatch(/default\.aspx|index\./i);
        expect(name, "a source with no words in its address needs a title").not.toMatch(/\d{5,}/);
        expect(name).toContain(" · ");
        expect(name, "a section or glued word needs a title").not.toMatch(
          / · (home|faq|emps|abrasuacontapj)( \(\d\))?$/,
        );
      }
    }
  });
});
