import { describe, expect, it } from "vitest";

import { currentConsentScopeText } from "./consent-text";

// The consent text is what a user accepts before connecting a bank, so it
// must say what the code does (ADR-0008, #98).
describe("currentConsentScopeText", () => {
  const text = currentConsentScopeText();

  it("does not claim that revoking at Meu Pluggy removes what Feudo already read", () => {
    expect(text).not.toContain("tem o mesmo efeito");
    expect(text).toContain(
      "Revogar o acesso do Feudo no Meu Pluggy só interrompe as próximas sincronizações",
    );
  });

  it("says household members see the transactions, not only accounts and balances", () => {
    expect(text).toContain("veem as contas, os saldos e as transações");
  });

  it.each([
    "gasto por categoria",
    "os pesos dos critérios",
    "os tipos de conta que a casa exige",
    "as correções que a casa fez nos dados dos bancos",
    "o que foi corrigido e a nota ou resposta dada, nunca o texto escrito",
    "se há lançamentos em outra moeda",
    "quantos meses ela deve cobrir",
    "os nomes das instituições",
    "a data a partir da qual os cálculos contam",
  ])("says the reading sends %s", (phrase) => {
    expect(text).toContain(phrase);
  });

  it("does not claim that only figures are sent", () => {
    expect(text).not.toContain("só os números");
  });

  it("names Anthropic as the recipient of the analyst's input", () => {
    expect(text).toContain("Anthropic");
  });
});
