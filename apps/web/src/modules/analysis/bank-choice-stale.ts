import type { AnalysisFact } from "@feudo/core";

import { formatIsoDate } from "@/lib/format-date";
import { t } from "./strings";

export type BankChoiceBasis = {
  month: string;
  optionIds: readonly string[];
  // Absent on inputs stored before the reading was given the list.
  banksInUse?: readonly string[];
  facts: readonly AnalysisFact[];
};

export type CurrentBankChoiceBasis = BankChoiceBasis & { analysisStart: string | null };

const OPTION_SCORE = /^banks\.option\.[a-z0-9_]+\.score$/;
const OPTION_IN_USE = /^banks\.option\.[a-z0-9_]+\.in_use$/;
const OPTION_CARD_COST = /^banks\.option\.[a-z0-9_]+\.card_cost$/;

function values(facts: readonly AnalysisFact[]): Map<string, string> {
  return new Map(facts.map((fact) => [fact.key, fact.value]));
}

const ANALYSIS_START_KEY = "ledger.analysis_start";
const SHOWN_DATE = /\d{2}\/\d{2}\/\d{4}/;

// Older readings carry no start fact at all, which must not read as a change.
function isAnalystV3Input(facts: Map<string, string>): boolean {
  return facts.has("profile.checking");
}

// The reading's sentence may add a note about a partial month, so only the
// date in it is compared.
function storedStartDate(facts: Map<string, string>): string | undefined {
  return SHOWN_DATE.exec(facts.get(ANALYSIS_START_KEY) ?? "")?.[0];
}

// The weights fact spells out each criterion's name, so a renamed criterion
// would read as a changed weight in every reading stored before the rename.
function comparable(key: string, value: string | undefined): string | undefined {
  return key === "banks.weights" ? value?.replace("Aprisionamento", "Facilidade de sair") : value;
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((entry) => right.includes(entry));
}

// Only what the choice rests on counts: balances move daily and must not. A
// bank that joined or left the options is one reason, not one per fact of it.
export function bankChoiceStaleReasons(
  reading: BankChoiceBasis,
  current: CurrentBankChoiceBasis,
): string[] {
  const then = values(reading.facts);
  const now = values(current.facts);
  const changed = (matches: (key: string) => boolean): boolean =>
    [...now.keys()].some(
      (key) => matches(key) && then.has(key) && comparable(key, then.get(key)) !== now.get(key),
    );
  const reasons: [boolean, string][] = [
    [reading.month < current.month, t.choice.stale.month],
    [!sameSet(reading.optionIds, current.optionIds), t.choice.stale.options],
    [
      // A bank the household uses but cannot choose has no option fact, so
      // connecting one shows only in the list itself.
      changed((key) => OPTION_IN_USE.test(key)) ||
        (reading.banksInUse !== undefined &&
          current.banksInUse !== undefined &&
          !sameSet(reading.banksInUse, current.banksInUse)),
      t.choice.stale.inUse,
    ],
    [changed((key) => key === "banks.weights"), t.choice.stale.weights],
    [changed((key) => key === "banks.account_type_filter"), t.choice.stale.filter],
    [changed((key) => OPTION_SCORE.test(key)), t.choice.stale.score],
    [changed((key) => OPTION_CARD_COST.test(key)), t.choice.stale.cardCost],
    [
      isAnalystV3Input(then) &&
        isAnalystV3Input(now) &&
        storedStartDate(then) !==
          (current.analysisStart === null ? undefined : formatIsoDate(current.analysisStart)),
      t.choice.stale.analysisStart,
    ],
  ];
  return reasons.flatMap(([stale, sentence]) => (stale ? [sentence] : []));
}
