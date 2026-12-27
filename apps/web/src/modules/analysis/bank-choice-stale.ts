import type { AnalysisFact } from "@feudo/core";

import { t } from "./strings";

export type BankChoiceBasis = {
  month: string;
  optionIds: readonly string[];
  facts: readonly AnalysisFact[];
};

const OPTION_SCORE = /^banks\.option\.[a-z0-9_]+\.score$/;
const OPTION_IN_USE = /^banks\.option\.[a-z0-9_]+\.in_use$/;
const OPTION_CARD_COST = /^banks\.option\.[a-z0-9_]+\.card_cost$/;

function values(facts: readonly AnalysisFact[]): Map<string, string> {
  return new Map(facts.map((fact) => [fact.key, fact.value]));
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((entry) => right.includes(entry));
}

// Only what the choice rests on counts: balances move daily and must not. A
// bank that joined or left the options is one reason, not one per fact of it.
export function bankChoiceStaleReasons(
  reading: BankChoiceBasis,
  current: BankChoiceBasis,
): string[] {
  const then = values(reading.facts);
  const now = values(current.facts);
  const changed = (matches: (key: string) => boolean): boolean =>
    [...now.keys()].some((key) => matches(key) && then.has(key) && then.get(key) !== now.get(key));
  const reasons: [boolean, string][] = [
    [reading.month < current.month, t.choice.stale.month],
    [!sameSet(reading.optionIds, current.optionIds), t.choice.stale.options],
    [changed((key) => OPTION_IN_USE.test(key)), t.choice.stale.inUse],
    [changed((key) => key === "banks.weights"), t.choice.stale.weights],
    [changed((key) => key === "banks.account_type_filter"), t.choice.stale.filter],
    [changed((key) => OPTION_SCORE.test(key)), t.choice.stale.score],
    [changed((key) => OPTION_CARD_COST.test(key)), t.choice.stale.cardCost],
  ];
  return reasons.flatMap(([stale, sentence]) => (stale ? [sentence] : []));
}
