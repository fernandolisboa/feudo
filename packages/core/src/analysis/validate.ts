import { institutionsNamedIn } from "../institutions/mentions";
import { institutionById } from "../institutions/institutions";
import type { AnalysisInput, AnalysisOutput, BankChoice } from "./contract";
import { extractNumberTokens } from "./numbers";

type BankChoiceTextField =
  "verdict" | "reasons" | "counterArgument" | "wouldWinIf" | "confirmAtBranch";

type AnalysisViolationField =
  | "summary"
  | "reading"
  | "banks"
  | "tradeOffs"
  | "counterArgument"
  | `bankChoice.${BankChoiceTextField}`;

export type AnalysisViolation =
  | { kind: "unsupported_number"; token: string; field: AnalysisViolationField }
  | { kind: "unknown_citation"; key: string }
  | { kind: "missing_bank_choice" }
  | { kind: "unexpected_bank_choice" }
  | { kind: "not_an_option"; bankId: string }
  | { kind: "runner_up_repeats_choice" }
  | { kind: "missing_runner_up" }
  | { kind: "unexpected_runner_up" }
  | { kind: "unlisted_bank_named"; institutionId: string };

function allowedNumberTokens(input: AnalysisInput): Set<string> {
  const allowed = new Set<string>();
  for (const token of extractNumberTokens(input.monthLabel)) {
    allowed.add(token);
  }
  for (const fact of input.facts) {
    for (const token of [...extractNumberTokens(fact.label), ...extractNumberTokens(fact.value)]) {
      allowed.add(token);
    }
  }
  return allowed;
}

function unsupportedNumberViolations(
  field: AnalysisViolationField,
  text: string,
  allowed: Set<string>,
  reported: Set<string>,
): AnalysisViolation[] {
  const violations: AnalysisViolation[] = [];
  for (const token of extractNumberTokens(text)) {
    const reportedKey = `${field}:${token}`;
    if (allowed.has(token) || reported.has(reportedKey)) {
      continue;
    }
    reported.add(reportedKey);
    violations.push({ kind: "unsupported_number", token, field });
  }
  return violations;
}

function choiceTexts(choice: BankChoice): [BankChoiceTextField, string][] {
  return [
    ["verdict", choice.verdict],
    ...choice.reasons.map((reason): [BankChoiceTextField, string] => ["reasons", reason]),
    ["counterArgument", choice.counterArgument],
    ...(choice.runnerUp === null
      ? []
      : [["wouldWinIf", choice.runnerUp.wouldWinIf] satisfies [BankChoiceTextField, string]]),
    ...choice.confirmAtBranch.map((item): [BankChoiceTextField, string] => [
      "confirmAtBranch",
      item,
    ]),
  ];
}

function runnerUpViolations(choice: BankChoice, options: Set<string>): AnalysisViolation[] {
  const { runnerUp } = choice;
  if (runnerUp === null) {
    return options.size > 1 ? [{ kind: "missing_runner_up" }] : [];
  }
  const violations: AnalysisViolation[] = options.has(runnerUp.bank)
    ? []
    : [{ kind: "not_an_option", bankId: runnerUp.bank }];
  if (options.size === 1) {
    violations.push({ kind: "unexpected_runner_up" });
  } else if (runnerUp.bank === choice.bank) {
    violations.push({ kind: "runner_up_repeats_choice" });
  }
  return violations;
}

// Readings stored before analyst-v3 have no bankChoice field at all, and are
// not judged for it.
function bankChoiceViolations(
  input: AnalysisInput,
  choice: BankChoice | null | undefined,
): AnalysisViolation[] {
  if (choice === undefined) {
    return [];
  }
  const options = new Set((input.bankOptions ?? []).map((option) => option.id));
  if (choice === null) {
    return options.size > 0 ? [{ kind: "missing_bank_choice" }] : [];
  }
  if (options.size === 0) {
    return [{ kind: "unexpected_bank_choice" }];
  }
  const chosen: AnalysisViolation[] = options.has(choice.bank)
    ? []
    : [{ kind: "not_an_option", bankId: choice.bank }];
  const nameable = new Set([...options, ...(input.banksInUse ?? []).map((bank) => bank.id)]);
  const named = new Set(choiceTexts(choice).flatMap(([, text]) => institutionsNamedIn(text)));
  return [
    ...chosen,
    ...runnerUpViolations(choice, options),
    ...[...named]
      .filter((id) => !nameable.has(id))
      .map((institutionId): AnalysisViolation => ({ kind: "unlisted_bank_named", institutionId })),
  ];
}

export function findAnalysisViolations(
  input: AnalysisInput,
  output: AnalysisOutput,
): AnalysisViolation[] {
  const allowed = allowedNumberTokens(input);
  const reportedNumbers = new Set<string>();
  const violations: AnalysisViolation[] = [];
  const prose: [AnalysisViolationField, string | undefined][] = [
    ["summary", output.summary],
    ["reading", output.reading],
    ["banks", output.banks],
  ];
  for (const [field, text] of prose) {
    if (text !== undefined) {
      violations.push(...unsupportedNumberViolations(field, text, allowed, reportedNumbers));
    }
  }
  for (const tradeOff of output.tradeOffs) {
    violations.push(
      ...unsupportedNumberViolations("tradeOffs", tradeOff, allowed, reportedNumbers),
    );
  }
  violations.push(
    ...unsupportedNumberViolations(
      "counterArgument",
      output.counterArgument,
      allowed,
      reportedNumbers,
    ),
  );

  const choice = output.bankChoice ?? null;
  if (choice !== null) {
    for (const [field, text] of choiceTexts(choice)) {
      violations.push(
        ...unsupportedNumberViolations(`bankChoice.${field}`, text, allowed, reportedNumbers),
      );
    }
  }
  violations.push(...bankChoiceViolations(input, output.bankChoice));

  const factKeys = new Set(input.facts.map((fact) => fact.key));
  const reportedKeys = new Set<string>();
  for (const key of [...output.citedKeys, ...(choice?.citedKeys ?? [])]) {
    if (!factKeys.has(key) && !reportedKeys.has(key)) {
      reportedKeys.add(key);
      violations.push({ kind: "unknown_citation", key });
    }
  }

  return violations;
}

export function describeViolations(violations: readonly AnalysisViolation[]): string {
  const numbers = new Set<string>();
  const keys = new Set<string>();
  const notOptions = new Set<string>();
  const unlisted = new Set<string>();
  const rules = new Set<string>();
  for (const violation of violations) {
    switch (violation.kind) {
      case "unsupported_number":
        numbers.add(violation.token);
        break;
      case "unknown_citation":
        keys.add(violation.key);
        break;
      case "not_an_option":
        notOptions.add(violation.bankId);
        break;
      case "unlisted_bank_named":
        unlisted.add(institutionById(violation.institutionId)?.name ?? violation.institutionId);
        break;
      case "missing_bank_choice":
        rules.add("bankChoice is required: the input lists banks you may choose.");
        break;
      case "unexpected_bank_choice":
        rules.add("bankChoice must be null: the input lists no bank you may choose.");
        break;
      case "runner_up_repeats_choice":
        rules.add("runnerUp must be a different bank from bank.");
        break;
      case "missing_runner_up":
        rules.add("runnerUp is required when you may choose two or more banks.");
        break;
      case "unexpected_runner_up":
        rules.add("runnerUp must be null when you may choose a single bank.");
        break;
      default:
        violation satisfies never;
    }
  }

  const listed = (lead: string, items: Set<string>) =>
    items.size === 0 ? [] : [`${lead}: ${[...items].join(", ")}.`];
  return [
    ...listed("Numbers not present in the inputs", numbers),
    ...listed("Unknown input keys", keys),
    ...listed("Not among the banks you may choose", notOptions),
    ...rules,
    ...listed("The bank choice names banks you may not name", unlisted),
  ].join(" ");
}
