import { describe, expect, it } from "vitest";

import { resolvePositionIssuer, type PositionIssuerInput } from "./issuer";

const CDB: PositionIssuerInput = {
  pick: { kind: "automatic" },
  accountType: "investment",
  productType: "CDB",
  name: "CDB 110% CDI",
  issuerName: null,
  issuerCnpj: null,
  connectionLabel: "XP Investimentos",
};
const BTG = { ...CDB, issuerName: "BANCO BTG PACTUAL S.A.", issuerCnpj: "30306294000145" };
const UNLISTED = { ...CDB, issuerName: "Banco Desconhecido S.A.", issuerCnpj: "11222333000181" };
const DEPOSIT = { ...BTG, accountType: "checking", productType: null } as const;

describe("resolvePositionIssuer", () => {
  it("takes the household's pick over the provider's issuer and the label", () => {
    expect(
      resolvePositionIssuer({ ...BTG, pick: { kind: "institution", institutionId: "inter" } }),
    ).toEqual({
      institutionId: "inter",
      source: "household",
      isAssumed: false,
      automaticInstitutionId: "btg",
    });
  });

  it("is unidentified when the household says it is outside the list", () => {
    expect(resolvePositionIssuer({ ...BTG, pick: { kind: "unlisted" } })).toEqual({
      institutionId: null,
      source: "household",
      isAssumed: false,
      automaticInstitutionId: "btg",
    });
  });

  it("takes the provider's issuer for a bank-issued instrument, never the broker's label", () => {
    expect(resolvePositionIssuer(BTG)).toEqual({
      institutionId: "btg",
      source: "issuer",
      isAssumed: false,
      automaticInstitutionId: "btg",
    });
  });

  it("takes the provider's issuer when only its name or only its CNPJ arrives", () => {
    expect(resolvePositionIssuer({ ...BTG, issuerCnpj: null }).institutionId).toBe("btg");
    expect(resolvePositionIssuer({ ...BTG, issuerName: null }).institutionId).toBe("btg");
  });

  it("stays unidentified when the provider's issuer is not in the list", () => {
    expect(resolvePositionIssuer(UNLISTED)).toEqual({
      institutionId: null,
      source: "issuer",
      isAssumed: false,
      automaticInstitutionId: null,
    });
  });

  it("assumes the label's institution for a bank-issued instrument with no issuer", () => {
    expect(resolvePositionIssuer(CDB)).toEqual({
      institutionId: "xp",
      source: "label",
      isAssumed: true,
      automaticInstitutionId: "xp",
    });
  });

  it("assumes nothing when the label names no institution", () => {
    expect(resolvePositionIssuer({ ...CDB, connectionLabel: "MeuPluggy" })).toEqual({
      institutionId: null,
      source: "label",
      isAssumed: false,
      automaticInstitutionId: null,
    });
  });

  it("leaves a deposit to the label, whatever issuer arrives, without calling it assumed", () => {
    expect(resolvePositionIssuer(DEPOSIT)).toEqual({
      institutionId: "xp",
      source: "label",
      isAssumed: false,
      automaticInstitutionId: "xp",
    });
  });
});
