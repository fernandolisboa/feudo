import { describe, expect, it } from "vitest";

import { isPlainName } from "./invitation-name";

describe("isPlainName", () => {
  it.each([
    "Ada",
    "João da Conceição",
    "Maria D'Ávila",
    "Joana Sant’Anna",
    "Sr. João",
    "Ana & Bia",
    "Família Silva & Cia.",
    "Casa 2.0",
    "Feudolândia",
    "Casa 12/2",
    "Silva S.A.",
    "Casa da Praia - ap. 12",
    "a".repeat(60),
  ])("keeps %j", (name) => {
    expect(isPlainName(name)).toBe(true);
  });

  it.each([
    ["too long", "a".repeat(61)],
    ["a line break", "Ana\nBia"],
    ["a line separator", "Ana\u2028Bia"],
    ["a control character", "Ana\u0007"],
    ["an invisible character", "exemplo\u200B.com"],
    ["a scheme", "veja https://x"],
    ["a www prefix", "WWW.exemplo"],
    ["a domain", "exemplo.com"],
    ["a domain with accents", "promoção.online"],
    ["a domain in full-width form", "exemplo．com"],
    ["an ideographic full stop", "exemplo。com"],
    ["an address", "ana@exemplo"],
    ["a numeric address", "192.168.0.1"],
    ["a phone number", "Ligue (11) 99999-9999"],
    ["a symbol before the dot", "☃.net"],
    ["an emoji before the dot", "🍕.ws"],
    ["an underscore before the dot", "a_.com"],
    ["a phone number with long dashes", "9999–9999"],
    ["a phone number with slashes", "11/99999/999"],
    ["the product's name", "Suporte Feudo"],
    ["the product's name in another case", "FEUDO: aviso"],
    ["an opening brace", "Ana {url"],
    ["a closing brace", "Ana}"],
    ["full-width braces", "Ana ｛url｝"],
  ])("rejects %s", (_, name) => {
    expect(isPlainName(name)).toBe(false);
  });
});
