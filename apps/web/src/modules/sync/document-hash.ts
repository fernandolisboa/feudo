import { createHmac } from "node:crypto";

export type DocumentHasher = (document: string) => string | null;

const CNPJ_DIGITS = 14;
const DOCUMENT_DIGIT_LENGTHS = new Set([11, CNPJ_DIGITS]);

const digitsOf = (document: string) => document.replace(/\D/g, "");

export function isCompanyDocument(document: string | null | undefined): boolean {
  return digitsOf(document ?? "").length === CNPJ_DIGITS;
}

// An unkeyed hash of an 11-digit CPF is reversible by enumeration, so the
// hash is an HMAC under a server-side secret (ADR-0008). Only the digits are
// hashed: providers format the same document with or without punctuation.
export function createDocumentHasher(documentHashKey: string): DocumentHasher {
  return (document) => {
    const digits = digitsOf(document);
    if (!DOCUMENT_DIGIT_LENGTHS.has(digits.length)) {
      return null;
    }
    return createHmac("sha256", documentHashKey).update(digits).digest("hex");
  };
}
