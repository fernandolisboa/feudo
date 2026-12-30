import { matchInstitutionByIssuer, matchInstitutionByLabel } from "../institutions/match";
import { classifyReserveProduct, RESERVE_PRODUCTS, type ReserveAccountType } from "./products";

export type InstitutionPick =
  { kind: "automatic" } | { kind: "unlisted" } | { kind: "institution"; institutionId: string };

export type PositionIssuerInput = {
  pick: InstitutionPick;
  accountType: ReserveAccountType;
  productType: string | null;
  name: string;
  issuerName: string | null;
  issuerCnpj: string | null;
  connectionLabel: string;
};

export type PositionIssuer = {
  institutionId: string | null;
  source: "household" | "issuer" | "label";
  // A bank-issued instrument placed by the connection's label alone, which may
  // name the broker rather than the issuer.
  isAssumed: boolean;
  automaticInstitutionId: string | null;
};

type Automatic = { id: string | null; source: "issuer" | "label" };

// An issuer the list lacks stays unidentified: falling back to the label would
// count the instrument against the broker's FGC limit.
function automaticIssuer(position: PositionIssuerInput, isIssuedProduct: boolean): Automatic {
  const { issuerName, issuerCnpj, connectionLabel } = position;
  if (isIssuedProduct && (issuerName !== null || issuerCnpj !== null)) {
    const issuer = { name: issuerName, cnpj: issuerCnpj };
    return { id: matchInstitutionByIssuer(issuer), source: "issuer" };
  }
  return { id: matchInstitutionByLabel(connectionLabel), source: "label" };
}

export function resolvePositionIssuer(position: PositionIssuerInput): PositionIssuer {
  const product = classifyReserveProduct(position);
  const isIssuedProduct = RESERVE_PRODUCTS[product].guarantee === "issued";
  const automatic = automaticIssuer(position, isIssuedProduct);
  const automaticInstitutionId = automatic.id;
  const { pick } = position;
  switch (pick.kind) {
    case "institution":
      return {
        institutionId: pick.institutionId,
        source: "household",
        isAssumed: false,
        automaticInstitutionId,
      };
    case "unlisted":
      return {
        institutionId: null,
        source: "household",
        isAssumed: false,
        automaticInstitutionId,
      };
    case "automatic":
      return {
        institutionId: automatic.id,
        source: automatic.source,
        isAssumed: isIssuedProduct && automatic.source === "label" && automatic.id !== null,
        automaticInstitutionId,
      };
  }
}
