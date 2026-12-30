import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { INSTITUTIONS } from "./institutions";
import { matchInstitutionByIssuer, matchInstitutionByLabel } from "./match";

describe("matchInstitutionByLabel", () => {
  it.each([
    ["Nubank", "nubank"],
    ["Banco Inter", "inter"],
    ["inter", "inter"],
    ["Itaú", "itau"],
    ["ITAU PERSONNALITE", "itau"],
    ["Bradesco", "bradesco"],
    ["next", "bradesco"],
    ["Banco do Brasil", "banco-do-brasil"],
    ["Caixa", "caixa"],
    ["Santander", "santander"],
    ["C6 Bank", "c6"],
    ["C6", "c6"],
    ["BTG", "btg"],
    ["BTG Pactual", "btg"],
    ["XP Investimentos", "xp"],
    ["Rico", "xp"],
    ["Sicoob Credicitrus", "sicoob"],
    ["PicPay", "picpay"],
    ["Mercado Pago", "mercado-pago"],
  ])("resolves %s to %s", (label, expected) => {
    expect(matchInstitutionByLabel(label)).toBe(expected);
  });

  it.each([
    "MeuPluggy",
    "",
    "   ",
    "Banco",
    "Investimentos",
    "Conta conjunta",
    "Nu",
    "Mercado Livre",
  ])("leaves %j unresolved", (label) => {
    expect(matchInstitutionByLabel(label)).toBeNull();
  });

  it("leaves a label two institutions share unresolved", () => {
    const [first, second] = INSTITUTIONS;
    if (!first || !second) throw new Error("fixture needs two institutions");
    const twins = [
      { ...first, name: "Banco Gêmeo" },
      { ...second, name: "Gêmeo Investimentos" },
    ];
    expect(matchInstitutionByLabel("Gêmeo", twins)).toBeNull();
  });

  it("resolves every institution's own name back to that institution", () => {
    for (const institution of INSTITUTIONS) {
      expect(matchInstitutionByLabel(institution.name)).toBe(institution.id);
    }
  });

  it("only ever returns null or a known institution id", () => {
    const ids = new Set(INSTITUTIONS.map((institution) => institution.id));
    fc.assert(
      fc.property(fc.string(), (label) => {
        const id = matchInstitutionByLabel(label);
        expect(id === null || ids.has(id)).toBe(true);
      }),
    );
  });
});

describe("matchInstitutionByIssuer", () => {
  it.each([
    ["the account holder's CNPJ", { name: null, cnpj: "30306294000145" }, "btg"],
    ["a covered member's CNPJ", { name: null, cnpj: "59285411000113" }, "btg"],
    ["Banco do Brasil's all-zero base", { name: null, cnpj: "00000000000191" }, "banco-do-brasil"],
    ["a CNPJ over a contradicting name", { name: "Banco Inter", cnpj: "30306294000145" }, "btg"],
    ["the legal name, however written", { name: "banco btg pactual sa", cnpj: null }, "btg"],
    ["a covered member's legal name", { name: "BANCO PAN S.A.", cnpj: null }, "btg"],
    ["the label when it is not a legal name", { name: "Itaú", cnpj: null }, "itau"],
    ["Banco do Brasil by name", { name: "Banco do Brasil", cnpj: null }, "banco-do-brasil"],
    ["a name that says Brasil too", { name: "Santander Brasil", cnpj: null }, "santander"],
    ["a junk all-zero CNPJ", { name: "Banco Inter", cnpj: "00000000000000" }, "inter"],
  ])("resolves %s", (_case, issuer, expected) => {
    expect(matchInstitutionByIssuer(issuer)).toBe(expected);
  });

  it.each([
    [
      "a CNPJ outside the list, whatever the name says",
      { name: "Banco Inter", cnpj: "11222333000181" },
    ],
    ["a name outside the list", { name: "Banco Desconhecido S.A.", cnpj: null }],
    [
      "another bank that is also 'do Brasil'",
      { name: "Banco Desconhecido do Brasil S.A.", cnpj: null },
    ],
    ["nothing", { name: null, cnpj: null }],
  ])("does not identify %s", (_case, issuer) => {
    expect(matchInstitutionByIssuer(issuer)).toBeNull();
  });
});

describe("matchInstitutionByIssuer, by name alone", () => {
  const byName = (name: string) => matchInstitutionByIssuer({ name, cnpj: null });

  it.each([
    ["NU FINANCEIRA S.A.", "nubank"],
    ["NU FINANCEIRA S.A. - SCFI", "nubank"],
    ["NU FINANCEIRA S.A. - CFI", "nubank"],
    ["Nu Financeira S.A. - Sociedade de Crédito, Financiamento e Investimento", "nubank"],
    ["Banco Pan", "btg"],
    ["PAN FINANCEIRA S.A.", "btg"],
    ["Banco Digio", "bradesco"],
    ["BCO C6 S.A.", "c6"],
    ["Nubank", "nubank"],
    ["Itaú Unibanco", "itau"],
    ["XP Investimentos", "xp"],
    ["Porto Bank", "itau"],
    ["CAIXA", "caixa"],
  ])("resolves %s to %s", (name, expected) => {
    expect(byName(name)).toBe(expected);
  });

  it.each([
    "Banco Caixa Geral - Brasil S.A.",
    "Porto Seguro Financeira",
    "Caixa Seguradora S.A.",
    "Nu",
    "S.A.",
    "Sociedade de Crédito, Financiamento e Investimento",
  ])("does not identify %s by a word it shares with a brand", (name) => {
    expect(byName(name)).toBeNull();
  });

  const listed = INSTITUTIONS.flatMap((institution) => {
    const guarantee = institution.depositGuarantee;
    const members = guarantee.fund === "FGC" ? guarantee.coveredMembers : [];
    return [institution.accountHolder, ...members].map(({ legalName }) => ({
      id: institution.id,
      name: legalName,
    }));
  });

  it("resolves every listed legal name, with or without a further company form", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...listed),
        fc.constantFrom("", " S.A.", " S/A", " LTDA", " - SCFI"),
        ({ id, name }, form) => {
          expect(byName(`${name}${form}`)).toBe(id);
        },
      ),
    );
  });

  it("identifies no listed bank's name once a word nobody has is added", () => {
    const banks = listed.filter(({ id }) => id !== "sicoob");
    fc.assert(
      fc.property(fc.constantFrom(...banks), ({ name }) => {
        expect(byName(`${name} Zyxw`)).toBeNull();
      }),
    );
  });
});

describe("matchInstitutionByIssuer, for a cooperative system", () => {
  const UNLISTED_CNPJ = "11222333000181";

  it.each(["Banco Cooperativo Sicoob S.A.", "Sicoob Credicitrus", "SICOOB"])(
    "resolves %s, whether or not the CNPJ that comes with it is listed",
    (name) => {
      expect(matchInstitutionByIssuer({ name, cnpj: null })).toBe("sicoob");
      expect(matchInstitutionByIssuer({ name, cnpj: UNLISTED_CNPJ })).toBe("sicoob");
    },
  );

  it("lets a listed CNPJ win over the cooperative's name", () => {
    expect(matchInstitutionByIssuer({ name: "Sicoob Credicitrus", cnpj: "30306294000145" })).toBe(
      "btg",
    );
  });

  it.each([null, "Cooperativa de Crédito Desconhecida", "Banco Sicoobank"])(
    "does not identify an unlisted CNPJ named %s",
    (name) => {
      expect(matchInstitutionByIssuer({ name, cnpj: UNLISTED_CNPJ })).toBeNull();
    },
  );
});
