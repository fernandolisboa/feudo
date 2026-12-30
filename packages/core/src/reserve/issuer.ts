import {
  issuerCnpjOrNull,
  matchInstitutionByIssuer,
  matchInstitutionByLabel,
} from "../institutions/match";
import { classifyReserveProduct, isBankIssued, type ReserveAccountType } from "./products";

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
  // name the broker rather than the issuer, or no institution at all.
  isAssumed: boolean;
  automaticInstitutionId: string | null;
  automaticIsAssumed: boolean;
};

type Automatic = { id: string | null; source: "issuer" | "label" };

// An issuer the list lacks stays unidentified: falling back to the label would
// count the instrument against the broker's FGC limit.
function automaticIssuer(position: PositionIssuerInput, bankIssued: boolean): Automatic {
  const { issuerName, connectionLabel } = position;
  const issuerCnpj = issuerCnpjOrNull(position.issuerCnpj);
  if (bankIssued && (issuerName !== null || issuerCnpj !== null)) {
    const issuer = { name: issuerName, cnpj: issuerCnpj };
    return { id: matchInstitutionByIssuer(issuer), source: "issuer" };
  }
  return { id: matchInstitutionByLabel(connectionLabel), source: "label" };
}

export function resolvePositionIssuer(position: PositionIssuerInput): PositionIssuer {
  const bankIssued = isBankIssued(classifyReserveProduct(position));
  const automatic = automaticIssuer(position, bankIssued);
  const automaticResult = {
    automaticInstitutionId: automatic.id,
    automaticIsAssumed: bankIssued && automatic.source === "label",
  };
  const { pick } = position;
  switch (pick.kind) {
    case "institution":
      return {
        institutionId: pick.institutionId,
        source: "household",
        isAssumed: false,
        ...automaticResult,
      };
    case "unlisted":
      return { institutionId: null, source: "household", isAssumed: false, ...automaticResult };
    case "automatic":
      return {
        institutionId: automatic.id,
        source: automatic.source,
        isAssumed: automaticResult.automaticIsAssumed,
        ...automaticResult,
      };
  }
}
