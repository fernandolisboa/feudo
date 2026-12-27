import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { INSTITUTIONS } from "../institutions/institutions";
import {
  analysisInputSchema,
  analysisOutputSchema,
  currentAnalysisOutputSchema,
  type AnalysisInput,
} from "./contract";
import { describeViolations, findAnalysisViolations } from "./validate";

const OPTIONS = [
  { id: "itau", name: "Itaú" },
  { id: "caixa", name: "Caixa" },
];

function input(overrides: Record<string, unknown> = {}): AnalysisInput {
  return analysisInputSchema.parse({
    kind: "monthly",
    month: "2026-09",
    monthLabel: "setembro de 2026",
    facts: [
      { key: "banks.option.itau.score", label: "Itaú: nota", value: "nota 70 de 100" },
      { key: "banks.option.caixa.score", label: "Caixa: nota", value: "nota 60 de 100" },
    ],
    bankOptions: OPTIONS,
    banksInUse: [{ id: "nubank", name: "Nubank" }],
    ...overrides,
  });
}

function choice(overrides: Record<string, unknown> = {}) {
  return {
    bank: "itau",
    verdict: "Encaixa melhor no jeito de vocês.",
    reasons: ["Tem nota 70 de 100."],
    counterArgument: "Vocês já usam o Nubank.",
    runnerUp: { bank: "caixa", wouldWinIf: "Se a agência da Caixa pesasse mais." },
    confirmAtBranch: ["Confirmem a abertura."],
    citedKeys: ["banks.option.itau.score"],
    ...overrides,
  };
}

function output(bankChoice: unknown) {
  return analysisOutputSchema.parse({
    reading: "Leitura.",
    tradeOffs: ["Uma troca."],
    counterArgument: "Um porém.",
    citedKeys: ["banks.option.itau.score"],
    ...(bankChoice === undefined ? {} : { bankChoice }),
  });
}

function violations(bankChoice: unknown, overrides: Record<string, unknown> = {}) {
  return findAnalysisViolations(input(overrides), output(bankChoice));
}

describe("bank choice contract", () => {
  const current = {
    summary: "Resumo.",
    reading: "Leitura.",
    tradeOffs: ["Uma troca."],
    counterArgument: "Um porém.",
    citedKeys: ["banks.option.itau.score"],
  };

  it("requires the summary and the bankChoice key, which may be null, and no bank paragraph", () => {
    expect(currentAnalysisOutputSchema.safeParse(current).success).toBe(false);
    expect(currentAnalysisOutputSchema.safeParse({ ...current, bankChoice: null }).success).toBe(
      true,
    );
    expect(
      currentAnalysisOutputSchema.safeParse({ ...current, bankChoice: choice() }).success,
    ).toBe(true);
  });

  it.each([
    ["verdict over 400", { verdict: "a".repeat(401) }],
    ["no reasons", { reasons: [] }],
    ["five reasons", { reasons: Array<string>(5).fill("a") }],
    ["reason over 500", { reasons: ["a".repeat(501)] }],
    ["counter-argument over 900", { counterArgument: "a".repeat(901) }],
    ["wouldWinIf over 500", { runnerUp: { bank: "caixa", wouldWinIf: "a".repeat(501) } }],
    ["nothing to confirm", { confirmAtBranch: [] }],
    ["six items to confirm", { confirmAtBranch: Array<string>(6).fill("a") }],
    ["item to confirm over 300", { confirmAtBranch: ["a".repeat(301)] }],
    ["no citations", { citedKeys: [] }],
    ["forty-one citations", { citedKeys: Array<string>(41).fill("a") }],
    ["blank verdict", { verdict: "  " }],
    ["a bank id that is not an id", { bank: "Itaú" }],
  ])("refuses %s", (_name, overrides) => {
    expect(
      analysisOutputSchema.safeParse({ ...current, bankChoice: choice(overrides) }).success,
    ).toBe(false);
  });

  it("accepts stored inputs without options and caps the lists at twenty", () => {
    const { bankOptions, banksInUse, ...stored } = input();
    expect(analysisInputSchema.safeParse(stored).success).toBe(true);
    const many = Array.from({ length: 21 }, (_, index) => ({
      id: `bank-${String(index)}`,
      name: "Banco",
    }));
    expect(analysisInputSchema.safeParse({ ...stored, bankOptions: many }).success).toBe(false);
    expect(analysisInputSchema.safeParse({ ...stored, banksInUse: many }).success).toBe(false);
    expect(bankOptions).toHaveLength(2);
    expect(banksInUse).toHaveLength(1);
  });
});

describe("bank choice violations", () => {
  it("accepts a choice among the options that only names options and banks in use", () => {
    expect(violations(choice())).toEqual([]);
  });

  it("ignores an answer that has no bankChoice field at all", () => {
    expect(violations(undefined)).toEqual([]);
  });

  it("requires a choice when there are options and refuses one when there are none", () => {
    expect(violations(null)).toEqual([{ kind: "missing_bank_choice" }]);
    expect(violations(choice(), { bankOptions: [] })).toEqual([{ kind: "unexpected_bank_choice" }]);
    expect(violations(choice(), { bankOptions: undefined })).toEqual([
      { kind: "unexpected_bank_choice" },
    ]);
    expect(violations(null, { bankOptions: [] })).toEqual([]);
  });

  it("rejects a chosen or runner-up bank that is not an option", () => {
    expect(
      violations(choice({ bank: "nubank", runnerUp: { bank: "xp", wouldWinIf: "Se mudasse." } })),
    ).toEqual([
      { kind: "not_an_option", bankId: "nubank" },
      { kind: "not_an_option", bankId: "xp" },
    ]);
  });

  it("rejects a runner-up equal to the chosen bank", () => {
    expect(violations(choice({ runnerUp: { bank: "itau", wouldWinIf: "Se mudasse." } }))).toEqual([
      { kind: "runner_up_repeats_choice" },
    ]);
  });

  it("requires a runner-up with two options and refuses one with a single option", () => {
    expect(violations(choice({ runnerUp: null }))).toEqual([{ kind: "missing_runner_up" }]);
    const single = {
      bankOptions: [OPTIONS[0]],
      banksInUse: [
        { id: "nubank", name: "Nubank" },
        { id: "caixa", name: "Caixa" },
      ],
    };
    expect(violations(choice(), single)).toEqual([
      { kind: "not_an_option", bankId: "caixa" },
      { kind: "unexpected_runner_up" },
    ]);
    expect(violations(choice({ runnerUp: null }), single)).toEqual([]);
  });

  it.each([
    ["verdict", { verdict: "Rende 3% a mais." }],
    ["reasons", { reasons: ["Rende 3% a mais."] }],
    ["counterArgument", { counterArgument: "Rende 3% a mais." }],
    ["wouldWinIf", { runnerUp: { bank: "caixa", wouldWinIf: "Se render 3% a mais." } }],
    ["confirmAtBranch", { confirmAtBranch: ["Confirmem os 3%."] }],
  ])("checks the numbers of %s", (field, overrides) => {
    expect(violations(choice(overrides))).toEqual([
      { kind: "unsupported_number", token: "3", field: `bankChoice.${field}` },
    ]);
  });

  it("rejects an unknown citation key of the choice", () => {
    expect(violations(choice({ citedKeys: ["banks.invented"] }))).toEqual([
      { kind: "unknown_citation", key: "banks.invented" },
    ]);
  });

  it.each([
    ["verdict", { verdict: "Melhor que o Santander." }],
    ["reasons", { reasons: ["Melhor que o Santander."] }],
    ["counterArgument", { counterArgument: "O Santander ganha." }],
    ["wouldWinIf", { runnerUp: { bank: "caixa", wouldWinIf: "Se o Santander sumisse." } }],
    ["confirmAtBranch", { confirmAtBranch: ["Comparem com o Santander."] }],
  ])("rejects a bank named in %s that is neither an option nor in use", (_field, overrides) => {
    expect(violations(choice(overrides))).toEqual([
      { kind: "unlisted_bank_named", institutionId: "santander" },
    ]);
  });

  it("accepts a runner-up only among distinct options, for any pair of listed banks", () => {
    const ids = INSTITUTIONS.map((institution) => institution.id);
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(...ids), { minLength: 1, maxLength: 6 }),
        fc.constantFrom(...ids),
        fc.option(fc.constantFrom(...ids)),
        (optionIds, bank, runnerUp) => {
          const found = violations(
            choice({
              bank,
              counterArgument: "Um porém.",
              runnerUp: runnerUp === null ? null : { bank: runnerUp, wouldWinIf: "Se mudasse." },
            }),
            { bankOptions: optionIds.map((id) => ({ id, name: id })) },
          );
          const valid =
            optionIds.includes(bank) &&
            (optionIds.length === 1
              ? runnerUp === null
              : runnerUp !== null && runnerUp !== bank && optionIds.includes(runnerUp));
          expect(found.length === 0).toBe(valid);
        },
      ),
    );
  });
});

describe("describeViolations for the bank choice", () => {
  it("spells out each rule for the retry message", () => {
    expect(describeViolations([{ kind: "missing_bank_choice" }])).toBe(
      "bankChoice is required: the input lists banks you may choose.",
    );
    expect(describeViolations([{ kind: "unexpected_bank_choice" }])).toBe(
      "bankChoice must be null: the input lists no bank you may choose.",
    );
    expect(
      describeViolations([
        { kind: "not_an_option", bankId: "nubank" },
        { kind: "not_an_option", bankId: "xp" },
        { kind: "runner_up_repeats_choice" },
        { kind: "missing_runner_up" },
        { kind: "unexpected_runner_up" },
        { kind: "unlisted_bank_named", institutionId: "santander" },
      ]),
    ).toBe(
      "Not among the banks you may choose: nubank, xp. runnerUp must be a different bank from bank. runnerUp is required when you may choose two or more banks. runnerUp must be null when you may choose a single bank. The bank choice names banks you may not name: Santander.",
    );
  });
});
