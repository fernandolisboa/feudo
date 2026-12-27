import { describe, expect, it } from "vitest";

import { bankChoiceStaleReasons, type BankChoiceBasis } from "./bank-choice-stale";
import { t } from "./strings";

const FACTS = [
  { key: "banks.weights", label: "Pesos", value: "Tarifas alto" },
  { key: "banks.account_type_filter", label: "Filtro", value: "conta conjunta" },
  { key: "banks.option.itau.score", label: "Itaú", value: "nota 70 de 100" },
  { key: "banks.option.itau.in_use", label: "Itaú", value: "a casa ainda não usa" },
  { key: "banks.option.itau.card_cost", label: "Itaú", value: "R$ 480,00 por ano" },
  { key: "banks.option.itau.waivers", label: "Itaú", value: "faltam R$ 1.000 de gasto" },
  { key: "profile.saved", label: "Guardado", value: "R$ 10.000,00" },
  { key: "profile.checking", label: "Conta corrente", value: "R$ 2.000,00" },
];

const READING: BankChoiceBasis = { month: "2026-09", optionIds: ["itau", "caixa"], facts: FACTS };

function today(changes: Record<string, string> = {}, over: Partial<BankChoiceBasis> = {}) {
  return {
    ...READING,
    facts: FACTS.map((fact) => ({ ...fact, value: changes[fact.key] ?? fact.value })),
    ...over,
  };
}

describe("bankChoiceStaleReasons", () => {
  it("finds nothing when nothing changed, whatever the option order", () => {
    expect(bankChoiceStaleReasons(READING, today({}, { optionIds: ["caixa", "itau"] }))).toEqual(
      [],
    );
  });

  it("does not count balances or waiver shortfalls, which move daily", () => {
    const current = today({
      "profile.saved": "R$ 12.345,00",
      "profile.checking": "R$ 1,00",
      "banks.option.itau.waivers": "faltam R$ 900 de gasto",
    });

    expect(bankChoiceStaleReasons(READING, current)).toEqual([]);
  });

  it("says a newer month has closed", () => {
    expect(bankChoiceStaleReasons(READING, today({}, { month: "2026-10" }))).toEqual([
      t.choice.stale.month,
    ]);
  });

  it("says the set of banks to choose from changed", () => {
    expect(bankChoiceStaleReasons(READING, today({}, { optionIds: ["itau"] }))).toEqual([
      t.choice.stale.options,
    ]);
  });

  it.each([
    ["banks.weights", "Tarifas baixo", t.choice.stale.weights],
    ["banks.account_type_filter", "conta conjunta e MEI", t.choice.stale.filter],
    ["banks.option.itau.score", "nota 71 de 100", t.choice.stale.score],
    ["banks.option.itau.in_use", "a casa já usa", t.choice.stale.inUse],
    ["banks.option.itau.card_cost", "R$ 0,00 por ano", t.choice.stale.cardCost],
  ])("says so when %s changed", (key, value, sentence) => {
    expect(bankChoiceStaleReasons(READING, today({ [key]: value }))).toEqual([sentence]);
  });
});
