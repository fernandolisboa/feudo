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

// "assumed": a bank-issued instrument placed by the connection's label alone,
// which may name the broker. "unidentified": nothing says which bank issued it,
// so it may be any of them. An issuer known to be outside the list is "known".
export type IssuerCertainty = "known" | "assumed" | "unidentified";

export type PositionIssuer = {
  institutionId: string | null;
  source: "household" | "issuer" | "label";
  certainty: IssuerCertainty;
  automaticInstitutionId: string | null;
  automaticCertainty: IssuerCertainty;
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
  const isAssumed = bankIssued && automatic.source === "label";
  const automaticCertainty: IssuerCertainty = !isAssumed
    ? "known"
    : automatic.id === null
      ? "unidentified"
      : "assumed";
  const automaticResult = { automaticInstitutionId: automatic.id, automaticCertainty };
  const { pick } = position;
  switch (pick.kind) {
    case "institution":
      return {
        institutionId: pick.institutionId,
        source: "household",
        certainty: "known",
        ...automaticResult,
      };
    case "unlisted":
      return { institutionId: null, source: "household", certainty: "known", ...automaticResult };
    case "automatic":
      return {
        institutionId: automatic.id,
        source: automatic.source,
        certainty: automaticCertainty,
        ...automaticResult,
      };
  }
}
