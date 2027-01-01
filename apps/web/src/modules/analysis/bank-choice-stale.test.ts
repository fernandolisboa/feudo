import { describe, expect, it } from "vitest";

import {
  bankChoiceStaleReasons,
  type BankChoiceBasis,
  type CurrentBankChoiceBasis,
} from "./bank-choice-stale";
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

function today(
  changes: Record<string, string> = {},
  over: Partial<BankChoiceBasis> = {},
): CurrentBankChoiceBasis {
  return {
    ...READING,
    analysisStart: null,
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

describe("bankChoiceStaleReasons on the banks the household uses", () => {
  const using = (...banksInUse: string[]) => ({ ...today(), banksInUse });
  const reading: BankChoiceBasis = { ...READING, banksInUse: ["itau"] };

  it("says so when a bank that cannot be chosen was connected", () => {
    expect(bankChoiceStaleReasons(reading, using("itau", "nubank"))).toEqual([
      t.choice.stale.inUse,
    ]);
  });

  it("says it once when an option also changed", () => {
    const current = {
      ...today({ "banks.option.itau.in_use": "a casa já usa" }),
      banksInUse: ["itau", "nubank"],
    };

    expect(bankChoiceStaleReasons(reading, current)).toEqual([t.choice.stale.inUse]);
  });

  it("finds nothing when the same banks come in another order", () => {
    const stored = { ...reading, banksInUse: ["nubank", "itau"] };

    expect(bankChoiceStaleReasons(stored, using("itau", "nubank"))).toEqual([]);
  });

  it("does not report a reading stored before the list was", () => {
    expect(bankChoiceStaleReasons(READING, using("nubank"))).toEqual([]);
  });
});

describe("bankChoiceStaleReasons on the calculation start", () => {
  const start = (value: string) => ({ key: "ledger.analysis_start", label: "Início", value });
  const reading = (facts: BankChoiceBasis["facts"]): BankChoiceBasis => ({ ...READING, facts });
  const withStart = (value: string) => reading([...FACTS, start(value)]);
  const current = (analysisStart: string | null) => ({ ...today(), analysisStart });

  it.each([
    ["moved", withStart("os números contam a partir de 01/03/2026"), "2026-04-15"],
    ["was set", reading(FACTS), "2026-04-15"],
    ["was cleared", withStart("15/04/2026"), null],
  ])("says so when the start %s", (_, then, now) => {
    expect(bankChoiceStaleReasons(then, current(now))).toEqual([t.choice.stale.analysisStart]);
  });

  it("ignores the partial-month note around the same date", () => {
    const then = withStart(
      "os números contam a partir de 15/04/2026; abril de 2026 conta só a partir desse dia",
    );

    expect(bankChoiceStaleReasons(then, current("2026-04-15"))).toEqual([]);
  });

  it("keeps a reading of today's averages current while starts differ", () => {
    const then = withStart("as médias contam a partir de 10/10/2026");

    expect(bankChoiceStaleReasons(then, current("2026-10-10"))).toEqual([]);
  });

  it("does not report a reading from before analyst-v3", () => {
    const old = reading([{ key: "banks.weights", label: "Pesos", value: "Tarifas alto" }]);

    expect(bankChoiceStaleReasons(old, current("2026-04-15"))).toEqual([]);
  });
});

describe("readings stored before the criterion was renamed", () => {
  const weights = (value: string) => ({
    month: "2026-10",
    optionIds: [],
    facts: [{ key: "banks.weights", label: "Pesos", value }],
    analysisStart: null,
  });
  const old = weights("Aprisionamento Alto (20%); Tarifas Alto (20%)");

  it("does not read the rename as a change of weights", () => {
    expect(
      bankChoiceStaleReasons(old, weights("Facilidade de sair Alto (20%); Tarifas Alto (20%)")),
    ).toEqual([]);
  });

  it("still reports a real change of weights", () => {
    expect(
      bankChoiceStaleReasons(old, weights("Facilidade de sair Baixo (10%); Tarifas Alto (20%)")),
    ).toEqual([t.choice.stale.weights]);
  });
});
