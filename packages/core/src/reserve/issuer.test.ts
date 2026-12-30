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
      automaticIsAssumed: false,
    });
  });

  it("is unidentified when the household says it is outside the list", () => {
    expect(resolvePositionIssuer({ ...BTG, pick: { kind: "unlisted" } })).toEqual({
      institutionId: null,
      source: "household",
      isAssumed: false,
      automaticInstitutionId: "btg",
      automaticIsAssumed: false,
    });
  });

  it("takes the provider's issuer for a bank-issued instrument, never the broker's label", () => {
    expect(resolvePositionIssuer(BTG)).toEqual({
      institutionId: "btg",
      source: "issuer",
      isAssumed: false,
      automaticInstitutionId: "btg",
      automaticIsAssumed: false,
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
      automaticIsAssumed: false,
    });
  });

  it("assumes the label's institution for a bank-issued instrument with no issuer", () => {
    expect(resolvePositionIssuer(CDB)).toEqual({
      institutionId: "xp",
      source: "label",
      isAssumed: true,
      automaticInstitutionId: "xp",
      automaticIsAssumed: true,
    });
  });

  it("only has the label to go by when it names no institution either", () => {
    expect(resolvePositionIssuer({ ...CDB, connectionLabel: "MeuPluggy" })).toEqual({
      institutionId: null,
      source: "label",
      isAssumed: true,
      automaticInstitutionId: null,
      automaticIsAssumed: true,
    });
  });

  it("leaves a deposit to the label, whatever issuer arrives, without calling it assumed", () => {
    expect(resolvePositionIssuer(DEPOSIT)).toEqual({
      institutionId: "xp",
      source: "label",
      isAssumed: false,
      automaticInstitutionId: "xp",
      automaticIsAssumed: false,
    });
  });

  it("remembers that the automatic issuer was assumed after the household picks another", () => {
    const picked = resolvePositionIssuer({
      ...CDB,
      pick: { kind: "institution", institutionId: "inter" },
    });
    expect(picked).toMatchObject({ isAssumed: false, automaticIsAssumed: true });
  });

  it("takes a LIG's issuer from the provider, though no fund covers it", () => {
    expect(resolvePositionIssuer({ ...BTG, productType: "LIG" })).toMatchObject({
      institutionId: "btg",
      source: "issuer",
    });
  });

  it.each(["00000000000000", "00.000.000/0000-00", "", "  ", "-"])(
    "reads the issuer CNPJ %j as none at all",
    (issuerCnpj) => {
      expect(resolvePositionIssuer({ ...CDB, issuerCnpj })).toMatchObject({
        institutionId: "xp",
        source: "label",
        isAssumed: true,
      });
      expect(resolvePositionIssuer({ ...BTG, issuerCnpj })).toMatchObject({
        institutionId: "btg",
        source: "issuer",
      });
    },
  );
});
