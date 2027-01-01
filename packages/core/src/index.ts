export type { Money } from "./money/money";
export {
  add,
  subtract,
  formatBRL,
  formatMoney,
  decimalToCentavos,
  HOUSEHOLD_CURRENCY,
  NonFiniteAmountError,
  NonIntegerAmountError,
} from "./money/money";

export type {
  RegistrationMode,
  RegistrationRefusalReason,
  RegistrationDecision,
} from "./auth/registration-policy";
export { evaluateRegistrationMode } from "./auth/registration-policy";

export type { RatePpm } from "./market-data/rates";
export {
  annualizeDailyPercentToRatePpm,
  InvalidDailyPercentError,
  InvalidRateError,
} from "./market-data/rates";
export { accumulate12MonthIpca, InvalidMonthlyRatesCountError } from "./market-data/ipca";
export { parsePercentToRatePpm, InvalidPercentStringError } from "./market-data/parse";

export type { IsoDateRange, YearMonth } from "./ledger/year-month";
export {
  InvalidIsoDateError,
  InvalidYearMonthError,
  formatShortMonth,
  formatYearMonth,
  isYearMonth,
  lastClosedMonth,
  localDateOf,
  monthsOfYear,
  parseYearMonth,
  shiftIsoDate,
  shiftYearMonth,
  yearMonthDayRange,
  yearMonthOf,
  yearOf,
} from "./ledger/year-month";

export {
  firstCompleteMonth,
  firstCountedMonth,
  isCounted,
  partialStartMonth,
} from "./ledger/analysis-start";

export type { AveragesBasis, CalculationStarts, SharedStart } from "./ledger/calculation-starts";
export {
  accountStart,
  averagesBasis,
  calculationStarts,
  earliestStart,
  peopleFingerprint,
  reportedStart,
  type ReportedStart,
  sharedStart,
  startsInMonth,
} from "./ledger/calculation-starts";

export type {
  HouseholdSubcategory,
  Kind,
  ProductCategoryId,
  ProductSubcategory,
  ProductSubcategoryId,
  SubcategoryRef,
  TransactionDirection,
} from "./ledger/categories/taxonomy";
export {
  KINDS,
  PRODUCT_CATEGORY_IDS,
  PRODUCT_SUBCATEGORIES,
  isKind,
  isProductCategoryId,
  isProductSubcategoryId,
  productSubcategory,
} from "./ledger/categories/taxonomy";

export {
  foldDescription,
  normalizeDescription,
  rulePatternFromDescription,
  matchesPattern,
  isGenericPattern,
  RULE_PATTERN_MIN_LENGTH,
} from "./ledger/categories/description";

export { mapProviderCategory, PLUGGY_CATEGORY_MAP } from "./ledger/categories/provider-mapping";

export type { ProductDefaultRule } from "./ledger/categories/default-rules";
export { PRODUCT_DEFAULT_RULES } from "./ledger/categories/default-rules";

export type {
  CategorizationRule,
  RuleAmount,
  CategorizableTransaction,
  CategorizationSource,
  Categorization,
} from "./ledger/categories/categorize";
export { categorize, isTooBroadRule, orderRules } from "./ledger/categories/categorize";

export type { KindContext } from "./ledger/categories/kinds";
export { categoryOf, kindOf } from "./ledger/categories/kinds";

export type { CurrencyAmount, UncategorizedSummary } from "./ledger/categories/uncategorized";
export { summarizeUncategorized } from "./ledger/categories/uncategorized";

export type {
  CategorySuggestion,
  NoSuggestionCause,
  QueueCandidate,
  QueueItem,
} from "./ledger/categories/suggest";
export { buildCategorizationQueue } from "./ledger/categories/suggest";

export type { FingerprintedTransaction } from "./ledger/categories/fingerprint";
export { suggestionFingerprint } from "./ledger/categories/fingerprint";

export type { AiBatchRow, AiSuggestionGroup } from "./ledger/categories/ai-batch";
export { batchForAiSuggestion } from "./ledger/categories/ai-batch";

export type { RecurringInput, FixedSuggestion } from "./ledger/categories/recurring";
export { suggestFixedSubcategories } from "./ledger/categories/recurring";

export type { CounterpartType } from "./ledger/transfers/pairing";
export { pairingReadRange } from "./ledger/transfers/pairing";

export type {
  DismissedLinkPair,
  LinkableTransaction,
  TransactionLink,
  TransactionLinkKind,
} from "./ledger/transfers/links";
export { suggestLinks } from "./ledger/transfers/links";

export type {
  InternalTransfer,
  LedgerAccountType,
  LedgerContext,
  LedgerTransaction,
  TransactionLinkRef,
} from "./ledger/transfers/resolve-ledger";
export { resolveLedger } from "./ledger/transfers/resolve-ledger";

export { summarizeLedger } from "./ledger/totals";
export { signedAmountCentavos } from "./ledger/signed-amount";

export type { AverageCardSpend, CardSpendLine } from "./ledger/card-spend";
export { averageCardSpend } from "./ledger/card-spend";

export type {
  AccountLine,
  AverageFixedCost,
  AverageFixedCostDetail,
  AverageFixedCostMonth,
  CategorySpending,
  DashboardLine,
  LedgerDashboard,
  MonthTotals,
  MonthlyPoint,
} from "./ledger/dashboard";
export type { AverageIncome } from "./ledger/dashboard";
export {
  averageFixedCost,
  averageIncome,
  buildLedgerDashboard,
  dashboardMonthRange,
  startsBeforeCategorizationWindow,
} from "./ledger/dashboard";

export type { ScheduledSummary } from "./ledger/scheduled";
export { isScheduled, splitScheduled, summarizeScheduled } from "./ledger/scheduled";

export { formatBasisPointsPercent, formatCompactReais } from "./money/format";

export {
  DEFAULT_RESERVE_MULTIPLE,
  MAX_RESERVE_MULTIPLE,
  MIN_RESERVE_MULTIPLE,
  RESERVE_TARGET_NOTICE_THRESHOLD_BASIS_POINTS,
} from "./reserve/constants";
export type { ReserveTarget } from "./reserve/target";
export { computeReserveTarget, InvalidReserveMultipleError } from "./reserve/target";
export type { ReserveTargetNoticeInput } from "./reserve/notice";
export { reserveNoticeOutdated, shouldNotifyReserveTargetChange } from "./reserve/notice";

export { FGC_LIMIT_PER_CONGLOMERATE, FGCOOP_LIMIT_PER_INSTITUTION } from "./institutions/fgc";

export type { BankProfileCriterion } from "./banking-intel/criteria";
export {
  BANK_PROFILE_CRITERIA,
  BANK_PROFILE_SCORE_MAX,
  BANK_PROFILE_SCORE_MIN,
} from "./banking-intel/criteria";

export type { CriterionNumericWeight, WeightLevels } from "./banking-intel/weights";
export {
  criterionShares,
  CRITERION_WEIGHT_MAX,
  CRITERION_WEIGHT_MIN,
  DEFAULT_WEIGHT_LEVELS,
  hasActiveLevel,
  isValidCriterionWeight,
  resolveCriteriaWeights,
} from "./banking-intel/weights";
export type {
  AccountType,
  AccountTypeFilter,
  AccountTypeRequirement,
  AccountTypeStatus,
  RequirementLevel,
  StoredAccountTypeFilter,
} from "./banking-intel/account-types";
export {
  ACCOUNT_TYPES,
  accountTypeRequirementsOf,
  DEFAULT_ACCOUNT_TYPE_FILTER,
  resolveAccountTypeFilter,
  unmetAccountTypeRequirements,
} from "./banking-intel/account-types";
export type {
  BankCandidate,
  BankComparison,
  BankScore,
  ComparisonBaseline,
  ComparisonSettings,
  CriterionComparison,
  ScorableBankProfile,
  StoredComparisonSettings,
} from "./banking-intel/scoring";
export {
  CANDIDATE_COUNT_MAX,
  CANDIDATE_COUNT_MIN,
  compareBanks,
  competitionPlace,
  DEFAULT_CANDIDATE_COUNT,
  DEFAULT_COMPARISON_SETTINGS,
  DEFAULT_PRO_CON_MIN_DIFFERENCE,
  isValidCandidateCount,
  isValidProConMinDifference,
  PRO_CON_MIN_DIFFERENCE_MAX,
  PRO_CON_MIN_DIFFERENCE_MIN,
  PRO_CON_MIN_DIFFERENCE_STEP,
  resolveComparisonSettings,
  topScoreLeaders,
} from "./banking-intel/scoring";
export type { CardWaiver, HouseholdBankCost, WaiverStatus } from "./banking-intel/household-cost";
export { bankCostForHousehold } from "./banking-intel/household-cost";
export type { AccountTypeOverride, CriterionScoreOverride } from "./banking-intel/overrides";
export {
  applyAccountTypeOverrides,
  applyScoreOverrides,
  referenceRevisedSinceOverride,
} from "./banking-intel/overrides";

export type {
  LiquidityMark,
  RateType,
  ReserveAccountType,
  ReserveProductId,
} from "./reserve/products";
export {
  LIQUIDITY_MARKS,
  RATE_TYPES,
  RESERVE_PRODUCTS,
  classifyReserveProduct,
} from "./reserve/products";
export type { PositionTax } from "./reserve/tax";
export { REGRESSIVE_INCOME_TAX_BRACKETS } from "./reserve/tax";
export type { ReserveMarketRates } from "./reserve/yield";
export type {
  ExclusionReason,
  PlacementEvaluation,
  PlacementYield,
  PositionGuarantee,
  PositionLiquidity,
  RankedPlacement,
  ReservePlacementRanking,
  ReservePositionAdvice,
  ReservePositionInput,
} from "./reserve/placement";
export {
  EXCLUSION_REASONS,
  rankReservePlacements,
  reservePositionAdvice,
} from "./reserve/placement";
export type { HolderEvidence } from "./reserve/holder";
export { resolveHolderHash } from "./reserve/holder";
export type { InstitutionPick, PositionIssuer, PositionIssuerInput } from "./reserve/issuer";
export { resolvePositionIssuer } from "./reserve/issuer";
export type { ReserveCoverage } from "./reserve/coverage";
export { computeReserveCoverage } from "./reserve/coverage";

export type {
  AnalysisFact,
  AnalysisInput,
  AnalysisKind,
  AnalysisOutput,
  BankChoice,
  BankOption,
} from "./analysis/contract";
export {
  ANALYSIS_KINDS,
  analysisFactSchema,
  analysisInputSchema,
  analysisOutputSchema,
  currentAnalysisOutputSchema,
} from "./analysis/contract";
export { extractNumberTokens } from "./analysis/numbers";
export type { AnalysisViolation } from "./analysis/validate";
export { describeViolations, findAnalysisViolations } from "./analysis/validate";

export type { YearMonthRange } from "./privacy/deletion";
export {
  DELETION_GRACE_DAYS,
  deletionPurgeAt,
  deletionPurgeCutoff,
  groupConsecutiveMonths,
} from "./privacy/deletion";
export type { SuccessionCandidate } from "./households/succession";
export { pickSuccessor } from "./households/succession";

export type {
  ArcaIncome,
  ArcaIncomeCategory,
  ArcaPosition,
  ArcaSummary,
} from "./arca-summary/schema";
export { ARCA_INCOME_CATEGORIES, arcaSummarySchema } from "./arca-summary/schema";
export type {
  ArcaSummaryAccount,
  ArcaSummaryIncomeLine,
  ArcaSummaryInput,
} from "./arca-summary/build";
export { buildArcaSummary } from "./arca-summary/build";
export type { ArcaSummaryAllowed } from "./arca-summary/restrict";
export { restrictArcaSummary } from "./arca-summary/restrict";

export type { ReplaceableTransaction, ReplacedTransaction } from "./sync/replaced-transactions";
export {
  findReplacementsToCarry,
  MAX_REPLACEMENT_DATE_GAP_DAYS,
} from "./sync/replaced-transactions";

export type {
  ReconnectedAccount,
  ReconnectedAccountMatch,
  ReconnectedItemMatch,
  ReconnectedTransaction,
  StoredReconnectedAccount,
  TransactionKeyPair,
} from "./sync/reconnected-item";
export { matchReconnectedItem } from "./sync/reconnected-item";
export type { SameAccountEvidence, SameAccountPair } from "./sync/same-accounts";
export { findSameAccounts } from "./sync/same-accounts";
export type { AccountCopy } from "./sync/counted-copy";
export { pickCountedCopy } from "./sync/counted-copy";
export type { AccountKind } from "./sync/account-people";
export { accountKind, resolveAccountPeople } from "./sync/account-people";
