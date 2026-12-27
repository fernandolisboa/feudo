import { PRODUCT_DEFAULT_RULES } from "./default-rules";
import {
  RULE_PATTERN_MIN_LENGTH,
  descriptionWithoutLocation,
  isGenericPattern,
  matchesPattern,
  normalizeDescription,
  stripOperationPrefix,
  stripStoredPatternInstallmentMarker,
} from "./description";
import { mapProviderCategory } from "./provider-mapping";
import { sameAmountGapCentavos, type AmountInCurrency } from "./same-amount";
import {
  productSubcategory,
  type ProductSubcategoryId,
  type SubcategoryRef,
  type TransactionDirection,
} from "./taxonomy";

export type RuleAmount = AmountInCurrency;

export type CategorizationRule = {
  id: string;
  pattern: string;
  direction: TransactionDirection | null;
  amount: RuleAmount | null;
  subcategory: SubcategoryRef;
  createdAt: Date;
};

export type CategorizableTransaction = {
  description: string;
  type: TransactionDirection;
  amountCentavos: number;
  currency: string;
  providerCategory: string | null;
  manual: SubcategoryRef | null;
};

export type CategorizationSource =
  "manual" | "rule" | "default" | "provider" | "internal_transfer" | "link";

export type Categorization = {
  subcategory: SubcategoryRef;
  source: CategorizationSource;
  ruleId: string | null;
};

function tokenCount(pattern: string): number {
  return pattern.split(" ").filter((token) => token !== "").length;
}

function compareById(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function preparedPattern(rule: CategorizationRule): string {
  const markerless = stripStoredPatternInstallmentMarker(rule.pattern);
  const pattern = markerless.length < RULE_PATTERN_MIN_LENGTH ? rule.pattern : markerless;
  // Without a direction, "PIX ENVIADO X" reduced to "X" would start matching
  // money received from X.
  if (rule.direction === null) {
    return pattern;
  }
  const counterparty = stripOperationPrefix(pattern);
  return counterparty.length < RULE_PATTERN_MIN_LENGTH || isGenericPattern(counterparty)
    ? pattern
    : counterparty;
}

// The single "prepare rules for matching" step: every caller goes through
// this, so a stored pattern's installment marker and operation words are
// stripped exactly once, before ranking, rather than at match time on every
// transaction. Stripping below the usable floor keeps the stored pattern.
export function orderRules(rules: readonly CategorizationRule[]): CategorizationRule[] {
  const prepared = rules.map((rule) => ({ ...rule, pattern: preparedPattern(rule) }));
  return prepared.sort((a, b) => {
    const amountBoundDelta = Number(b.amount !== null) - Number(a.amount !== null);
    if (amountBoundDelta !== 0) return amountBoundDelta;

    const tokensDelta = tokenCount(b.pattern) - tokenCount(a.pattern);
    if (tokensDelta !== 0) return tokensDelta;

    const lengthDelta = b.pattern.length - a.pattern.length;
    if (lengthDelta !== 0) return lengthDelta;

    const createdAtDelta = b.createdAt.getTime() - a.createdAt.getTime();
    if (createdAtDelta !== 0) return createdAtDelta;

    return compareById(a.id, b.id);
  });
}

function directionMatches(
  ruleDirection: TransactionDirection | null,
  transactionType: TransactionDirection,
): boolean {
  return ruleDirection === null || ruleDirection === transactionType;
}

// A generic text ("PIX ENVIADO") alone covers unrelated payments; bound to one
// exact amount it is narrow enough to be a rule.
export function isTooBroadRule(rule: Pick<CategorizationRule, "pattern" | "amount">): boolean {
  return rule.amount === null && isGenericPattern(rule.pattern);
}

function merchantTokensCovered(
  normalizedDescription: string,
  merchantTokenCount: number,
  pattern: string,
): number {
  const before = ` ${normalizedDescription} `.split(` ${pattern} `)[0] ?? "";
  return Math.max(0, Math.min(tokenCount(pattern), merchantTokenCount - tokenCount(before)));
}

// On a line that carries the issuer's location, a long rule may be long only
// because of the city, which other merchants there share: what counts is how
// much of the merchant it names.
function bestUnboundRule(
  rules: readonly CategorizationRule[],
  normalizedDescription: string,
  merchant: string | null,
): CategorizationRule | undefined {
  if (merchant === null) {
    return rules[0];
  }
  const merchantTokenCount = tokenCount(merchant);
  const covered = (rule: CategorizationRule): number =>
    merchantTokensCovered(normalizedDescription, merchantTokenCount, rule.pattern);
  return [...rules].sort(
    (a, b) =>
      covered(b) - covered(a) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      compareById(a.id, b.id),
  )[0];
}

// Amount-bound rules win over any-amount ones, and among them the one
// nearest to the transaction's amount (same-amount.ts): an exact amount beats
// a rounded installment of another. Ties keep the order the rules came in.
function householdRuleFor(
  transaction: CategorizableTransaction,
  normalizedDescription: string,
  orderedRules: readonly CategorizationRule[],
): CategorizationRule | undefined {
  const matching = orderedRules.filter(
    (rule) =>
      directionMatches(rule.direction, transaction.type) &&
      matchesPattern(normalizedDescription, rule.pattern) &&
      !isTooBroadRule(rule),
  );

  let nearest: { rule: CategorizationRule; gap: number } | null = null;
  for (const rule of matching) {
    if (rule.amount === null) continue;
    const gap = sameAmountGapCentavos(rule.amount, transaction);
    if (gap !== null && (nearest === null || gap < nearest.gap)) {
      nearest = { rule, gap };
    }
  }
  return (
    nearest?.rule ??
    bestUnboundRule(
      matching.filter((rule) => rule.amount === null),
      normalizedDescription,
      descriptionWithoutLocation(transaction.description),
    )
  );
}

// The bank labels some money going out with an income category
// ("Entrepreneurial activities" on a payment to a business).
function providerSubcategoryFor(
  transaction: CategorizableTransaction,
): ProductSubcategoryId | null {
  const id = mapProviderCategory(transaction.providerCategory);
  if (id !== null && transaction.type === "debit" && productSubcategory(id).kind === "income") {
    return null;
  }
  return id;
}

export function categorize(
  transaction: CategorizableTransaction,
  orderedRules: readonly CategorizationRule[],
): Categorization | null {
  if (transaction.manual !== null) {
    return { subcategory: transaction.manual, source: "manual", ruleId: null };
  }

  const normalizedDescription = normalizeDescription(transaction.description);

  const householdRule = householdRuleFor(transaction, normalizedDescription, orderedRules);
  if (householdRule) {
    return { subcategory: householdRule.subcategory, source: "rule", ruleId: householdRule.id };
  }

  const defaultRule = PRODUCT_DEFAULT_RULES.find(
    (rule) =>
      directionMatches(rule.direction, transaction.type) &&
      matchesPattern(normalizedDescription, rule.pattern),
  );
  if (defaultRule) {
    return {
      subcategory: { type: "product", id: defaultRule.subcategoryId },
      source: "default",
      ruleId: null,
    };
  }

  const providerSubcategoryId = providerSubcategoryFor(transaction);
  if (providerSubcategoryId !== null) {
    return {
      subcategory: { type: "product", id: providerSubcategoryId },
      source: "provider",
      ruleId: null,
    };
  }

  return null;
}
