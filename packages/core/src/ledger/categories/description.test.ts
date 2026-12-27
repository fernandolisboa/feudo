import { describe, expect, it } from "vitest";
import {
  OPERATION_PREFIXES,
  isGenericPattern,
  matchesPattern,
  normalizeDescription,
  rulePatternFromDescription,
  stripInstallmentMarker,
  stripOperationPrefix,
  stripStoredPatternInstallmentMarker,
} from "./description";

describe("normalizeDescription", () => {
  it("strips diacritics, uppercases and collapses punctuation to single spaces", () => {
    expect(normalizeDescription("Pix enviado – Condomínio 09/2026")).toBe(
      "PIX ENVIADO CONDOMINIO 09 2026",
    );
  });

  it("trims leading and trailing separators", () => {
    expect(normalizeDescription("  compra cartão  ")).toBe("COMPRA CARTAO");
  });

  it("returns an empty string for input with no alphanumeric characters", () => {
    expect(normalizeDescription("--- ***")).toBe("");
  });

  it("strips a trailing installment marker given as its own token", () => {
    expect(normalizeDescription("Some Store PARC03/10")).toBe("SOME STORE");
  });

  it("strips a trailing installment marker glued to the truncated merchant name", () => {
    expect(normalizeDescription("Some MerchantPARC10/12")).toBe("SOME MERCHANT");
  });

  it("leaves a description with no installment marker unchanged", () => {
    expect(normalizeDescription("Padaria Estrela")).toBe("PADARIA ESTRELA");
  });

  it("does not strip a PARC-like run that is not exactly two digits on each side", () => {
    expect(normalizeDescription("Loja PARC031/100")).toBe("LOJA PARC031 100");
    expect(normalizeDescription("Loja PARC3/1")).toBe("LOJA PARC3 1");
  });

  it("does not strip an installment marker that is not at the end of the description", () => {
    expect(normalizeDescription("Loja PARC03/10 taxa extra")).toBe("LOJA PARC03 10 TAXA EXTRA");
  });

  it("leaves a marker with no total unchanged, since a description always carries one", () => {
    expect(normalizeDescription("Compra PARC12")).toBe("COMPRA PARC12");
  });

  it("strips stacked installment markers down to their base text in one call", () => {
    expect(normalizeDescription("Loja PARC01/02 PARC03/04")).toBe("LOJA");
  });

  it("never strips a description down to nothing: a marker-only text is left as it normalizes", () => {
    expect(normalizeDescription("PARC03/10")).toBe("PARC03 10");
  });
});

describe("stripInstallmentMarker", () => {
  it("strips a trailing installment marker with its total, as normalizeDescription feeds it", () => {
    expect(stripInstallmentMarker("SOME STORE PARC03 10")).toBe("SOME STORE");
  });

  it("leaves a marker with no total alone", () => {
    expect(stripInstallmentMarker("SOME STORE PARC03")).toBe("SOME STORE PARC03");
  });

  it("leaves a pattern with no installment marker unchanged", () => {
    expect(stripInstallmentMarker("SOME STORE")).toBe("SOME STORE");
  });

  it("never returns an empty string", () => {
    expect(stripInstallmentMarker("PARC03 10")).toBe("PARC03 10");
  });
});

describe("stripStoredPatternInstallmentMarker", () => {
  it("strips a trailing installment marker with no following digit pair, as an old stored pattern has it", () => {
    expect(stripStoredPatternInstallmentMarker("SOME STORE PARC03")).toBe("SOME STORE");
    expect(stripStoredPatternInstallmentMarker("SOME MERCHANTPARC10")).toBe("SOME MERCHANT");
  });

  it("also strips a marker that does carry a total, since a stored pattern may have either shape", () => {
    expect(stripStoredPatternInstallmentMarker("SOME STORE PARC03 10")).toBe("SOME STORE");
  });

  it("leaves a pattern with no installment marker unchanged", () => {
    expect(stripStoredPatternInstallmentMarker("SOME STORE")).toBe("SOME STORE");
  });

  it("can strip a bare counter down to nothing: callers guard the minimum length themselves", () => {
    expect(stripStoredPatternInstallmentMarker("PARC03")).toBe("");
  });
});

describe("rulePatternFromDescription", () => {
  it("drops purely numeric tokens and the operation words", () => {
    expect(rulePatternFromDescription("Pix enviado – Condomínio 09/2026")).toBe("CONDOMINIO");
  });

  it("proposes nothing when every token is numeric", () => {
    expect(rulePatternFromDescription("09/2026")).toBe("");
  });

  it("proposes nothing for empty input", () => {
    expect(rulePatternFromDescription("   ")).toBe("");
  });

  it("keeps the longest contiguous non-numeric run when a number sits in the middle", () => {
    expect(rulePatternFromDescription("Pix enviado condominio residencial 0912 abc")).toBe(
      "CONDOMINIO RESIDENCIAL",
    );
  });

  it("prefers the merchant after the card number when both runs are equally long", () => {
    expect(rulePatternFromDescription("Compra cartao 1234 Academia XYZ")).toBe("ACADEMIA XYZ");
  });

  it("drops a numeric token at the start of the description", () => {
    expect(rulePatternFromDescription("1234 Academia XYZ")).toBe("ACADEMIA XYZ");
  });

  it("drops a numeric token at the end of the description", () => {
    expect(rulePatternFromDescription("Academia XYZ 1234")).toBe("ACADEMIA XYZ");
  });

  it("returns a pattern that matches its own description even with a number in the middle", () => {
    const description = "Compra cartao 1234 Academia XYZ";
    const pattern = rulePatternFromDescription(description);
    expect(matchesPattern(normalizeDescription(description), pattern)).toBe(true);
  });
});

describe("rulePatternFromDescription on bank wordings", () => {
  it.each([
    ["Transferência enviada pelo Pix|99 EXEMPLO LTDA.", "EXEMPLO LTDA"],
    ["Transferência Recebida|ACME TECNOLOGIA LTDA", "ACME TECNOLOGIA LTDA"],
    ["Pix recebido ACME TECNOLOGIA LTDA", "ACME TECNOLOGIA LTDA"],
    ["Transferência Pix recebida ACME TECNOLOGIA LTDA", "ACME TECNOLOGIA LTDA"],
    ["Pagamento com QR Pix MARIA EXEMPLO", "MARIA EXEMPLO"],
    ["Compra no débito via NuPay|LOJA EXEMPLO", "LOJA EXEMPLO"],
    ["MP *EXEMPLO        .CIDADE   BRA", "MP EXEMPLO"],
    ["GITHUB, INC.       5.0000.CIDADE EXEM FL", "GITHUB INC"],
    ["SQ *LOJA EXEMPLO   5.0000.CIDADE EXEM  FL", "SQ LOJA EXEMPLO"],
    ["Apple.Com/Bill", "APPLE COM BILL"],
    ["ELEVENLABS.IO", "ELEVENLABS IO"],
    ["Loja Exemplo PARC01/10        .CIDADE   BRA", "LOJA EXEMPLO"],
  ])("proposes, for %s, %s", (description, pattern) => {
    expect(rulePatternFromDescription(description)).toBe(pattern);
    expect(matchesPattern(normalizeDescription(description), pattern)).toBe(true);
  });

  it.each([
    "Transferência enviada pelo Pix",
    "Pix recebido",
    "Pagamento efetuado",
    "Pagamento de boleto 123456",
    "TED 001 LTDA",
  ])("proposes nothing for the bare operation line %s", (description) => {
    expect(rulePatternFromDescription(description)).toBe("");
  });

  it("keeps the location in the normalized description, so stored patterns still match", () => {
    expect(normalizeDescription("MP *EXEMPLO        .CIDADE   BRA")).toBe("MP EXEMPLO CIDADE BRA");
  });
});

describe("rulePatternFromDescription floor and cost", () => {
  it.each([
    ["Pix recebido AB", "PIX RECEBIDO AB"],
    ["Pix recebido AB 123 4", "PIX RECEBIDO AB"],
    ["AB", ""],
    ["LOJA 123 AB", "LOJA"],
    ["AB 123 SA", ""],
  ])("never proposes a text under the minimum length: %s gives %j", (description, pattern) => {
    expect(rulePatternFromDescription(description)).toBe(pattern);
  });

  it.each([
    ["spaces", `LOJA .${" ".repeat(40_000)}1`],
    ["spaced words", `LOJA .${" a".repeat(20_000)}1`],
    ["dots", `LOJA${" .".repeat(20_000)}1`],
  ])("reads a hostile line of %s quickly", (_, description) => {
    const started = Date.now();
    rulePatternFromDescription(description);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("stripOperationPrefix", () => {
  it("lists the prefixes longest first", () => {
    const lengths = OPERATION_PREFIXES.map((prefix) => prefix.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
    for (const prefix of OPERATION_PREFIXES) {
      expect(normalizeDescription(prefix)).toBe(prefix);
    }
  });

  it.each([
    ["TRANSFERENCIA ENVIADA PELO PIX ACME", "ACME"],
    ["COMPRA NO DEBITO VIA NUPAY LOJA", "LOJA"],
    ["REEMBOLSO RECEBIDO PELO PIX ACME", "ACME"],
    ["PAGAMENTO COM CODIGO QR PIX ACME", "ACME"],
  ])("strips one prefix from the start of %s", (text, stripped) => {
    expect(stripOperationPrefix(text)).toBe(stripped);
  });

  it.each(["PIX RECEBIDO", "ACME PIX RECEBIDO", "PIX RECEBIDOS ACME"])(
    "leaves %s alone",
    (text) => {
      expect(stripOperationPrefix(text)).toBe(text);
    },
  );
});

describe("isGenericPattern", () => {
  it.each(["", "PIX", "TRANSFERENCIA ENVIADA PELO PIX", "COMPRA NO DEBITO 123", "LTDA S A"])(
    "treats %j as generic",
    (pattern) => {
      expect(isGenericPattern(pattern)).toBe(true);
    },
  );

  it.each([
    "PAGAMENTO DE FATURA",
    "DEPOSITO",
    "SALDO",
    "DINHEIRO RESERVADO",
    "DINHEIRO RETIRADO",
    "RESGATE",
    "APLICACAO",
    "PIX ACME",
  ])("treats %s as specific", (pattern) => {
    expect(isGenericPattern(pattern)).toBe(false);
  });
});

describe("matchesPattern", () => {
  it("matches a pattern that is a whole-token subsequence of the description", () => {
    expect(matchesPattern("PIX ENVIADO CONDOMINIO RESIDENCIAL", "PIX ENVIADO CONDOMINIO")).toBe(
      true,
    );
  });

  it("does not match a partial-token overlap", () => {
    expect(matchesPattern("UBER EATS PENDING", "UBER EAT")).toBe(false);
  });

  it("matches a pattern occurring in the middle of the description", () => {
    expect(matchesPattern("COMPRA CARTAO UBER EATS PENDING", "UBER EATS")).toBe(true);
  });

  it("never matches an empty pattern", () => {
    expect(matchesPattern("ANYTHING AT ALL", "")).toBe(false);
    expect(matchesPattern("", "")).toBe(false);
  });
});
