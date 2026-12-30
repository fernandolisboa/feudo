import type { z } from "zod";

import { decimalToCentavos, InvalidPercentStringError, parsePercentToRatePpm } from "@feudo/core";

import { isCompanyDocument, type DocumentHasher } from "../document-hash";
import type {
  AccountType,
  NormalizedAccount,
  NormalizedTransaction,
  ProviderConnection,
  RateType,
} from "./provider";
import {
  normalizedAccountSchema,
  normalizedTransactionSchema,
  ProviderResponseShapeError,
} from "./provider";
import type {
  PluggyAccount,
  PluggyInvestment,
  PluggyItem,
  PluggyTransaction,
} from "./pluggy-schemas";

function isoDateOnly(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match?.[1] ?? null;
}

function instantOrNull(value: string | null): Date | null {
  const instant = value === null ? null : new Date(value);
  return instant === null || Number.isNaN(instant.getTime()) ? null : instant;
}

const BARE_ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Pluggy names a plain calendar day the same way it names a real instant: a
// timestamp at exact UTC midnight. That timestamp carries no time-zone
// information (converting it to the household's zone would land it on the
// previous day everywhere west of UTC), so it is read as a date, never as an
// instant to localize later (CONTEXT.md's Transaction). Decided on the
// parsed instant's own UTC clock fields rather than the string's suffix, so
// "+00:00", extra fractional digits or any other spelling of exact midnight
// UTC all resolve the same way.
function occurredAtOf(value: string): Date | null {
  if (BARE_ISO_DATE_PATTERN.test(value)) {
    return null;
  }
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) {
    return null;
  }
  const isExactUtcMidnight =
    instant.getUTCHours() === 0 &&
    instant.getUTCMinutes() === 0 &&
    instant.getUTCSeconds() === 0 &&
    instant.getUTCMilliseconds() === 0;
  return isExactUtcMidnight ? null : instant;
}

function currencyOf(code: string): string {
  return code.toUpperCase();
}

function hashOrNull(hasher: DocumentHasher, document: string | null | undefined): string | null {
  return document ? hasher(document) : null;
}

export function normalizeItem(item: PluggyItem): ProviderConnection {
  const status = item.status.trim().toUpperCase();
  return {
    providerItemId: item.id,
    institutionName: item.connector.name,
    institutionProviderId: String(item.connector.id),
    lastUpdatedAt: instantOrNull(item.lastUpdatedAt),
    needsReauthorization: status === "LOGIN_ERROR",
    isUpdating: status === "UPDATING",
  };
}

const ACCOUNT_TYPE_BY_SUBTYPE: Record<string, AccountType> = {
  CHECKING_ACCOUNT: "checking",
  SAVINGS_ACCOUNT: "savings",
  CREDIT_CARD: "credit_card",
};

// A normalized shape that fails its own schema is a payload Feudo does not
// understand, the same failure as an unparseable page: it must surface as a
// typed provider error, never as a raw ZodError out of a Server Action.
function normalizeOrThrow<Shape>(
  schema: z.ZodType<Shape>,
  value: unknown,
  endpoint: string,
): Shape {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ProviderResponseShapeError(endpoint);
  }
  return parsed.data;
}

// An account whose subtype Feudo does not model yet is skipped, not fatal:
// one unknown product must not keep the rest of the bank out.
export function normalizeAccount(
  account: PluggyAccount,
  hasher: DocumentHasher,
): NormalizedAccount | null {
  const type = ACCOUNT_TYPE_BY_SUBTYPE[account.subtype];
  if (!type) {
    return null;
  }
  return normalizeOrThrow(
    normalizedAccountSchema,
    {
      providerAccountId: account.id,
      providerItemId: account.itemId,
      type,
      productType: null,
      name: account.name,
      balanceCentavos: decimalToCentavos(account.balance),
      currency: currencyOf(account.currencyCode),
      holderDocumentHash: hashOrNull(hasher, account.taxNumber),
      holderIsCompany: isCompanyDocument(account.taxNumber),
      ratePpm: null,
      spreadPpm: null,
      rateType: null,
      dueDate: null,
      acquisitionDate: null,
      issuerName: null,
      issuerCnpj: null,
    },
    "accounts",
  );
}

// Pluggy names the index a fixed-income rate is quoted against ("CDI",
// "IPCA", "SELIC", "PRE"...). Only the two the reserve ranking resolves
// numerically get their own kind (ADR-0009); everything else is "other".
function rateTypeOf(investment: PluggyInvestment): RateType | null {
  const raw = investment.rateType?.trim().toUpperCase() ?? "";
  if (raw === "CDI") {
    return "percentage_of_cdi";
  }
  if (raw.startsWith("IPCA")) {
    return "inflation_linked";
  }
  if (raw === "PRE" || raw === "PREFIXADO" || raw === "FIXED") {
    return "fixed_annual";
  }
  if (raw === "" && typeof investment.fixedAnnualRate === "number") {
    return "fixed_annual";
  }
  if (raw === "") {
    return null;
  }
  return "other";
}

function percentToPpm(percent: number | null | undefined): number | null {
  if (typeof percent !== "number" || !Number.isFinite(percent)) {
    return null;
  }
  try {
    return parsePercentToRatePpm(percent.toString());
  } catch (error) {
    if (error instanceof InvalidPercentStringError) {
      return null;
    }
    throw error;
  }
}

// Pluggy quotes fixed income in two fields: `rate` is the percentage of the
// index and `fixedAnnualRate` the fixed yearly part ("100% CDI + 5%",
// "IPCA + 10%"). A shape Feudo cannot read is unknown, never guessed.
function ratesOf(
  investment: PluggyInvestment,
  rateType: RateType | null,
): Pick<NormalizedAccount, "ratePpm" | "spreadPpm"> {
  const { rate, fixedAnnualRate } = investment;
  switch (rateType) {
    case "inflation_linked": {
      const wholeIndex = typeof rate !== "number" || rate === 100;
      return { ratePpm: wholeIndex ? percentToPpm(fixedAnnualRate) : null, spreadPpm: null };
    }
    case "percentage_of_cdi": {
      const ratePpm = percentToPpm(rate);
      const hasSpread = ratePpm !== null && fixedAnnualRate !== 0;
      return { ratePpm, spreadPpm: hasSpread ? percentToPpm(fixedAnnualRate) : null };
    }
    case "fixed_annual":
      return { ratePpm: percentToPpm(fixedAnnualRate ?? rate), spreadPpm: null };
    case "other":
    case null:
      return { ratePpm: percentToPpm(rate), spreadPpm: null };
  }
}

// Postgres text refuses the NUL character, which would fail the whole sync.
function issuerNameOf(issuer: string | null | undefined): string | null {
  return issuer?.replaceAll("\u0000", "").trim() || null;
}

function issuerCnpjOf(cnpj: string | null | undefined): string | null {
  const digits = cnpj?.replace(/[\s./-]/g, "") ?? "";
  return /^\d{14}$/.test(digits) ? digits : null;
}

export function normalizeInvestment(investment: PluggyInvestment): NormalizedAccount {
  const rateType = rateTypeOf(investment);
  return normalizeOrThrow(
    normalizedAccountSchema,
    {
      providerAccountId: investment.id,
      providerItemId: investment.itemId,
      type: "investment",
      productType: investment.subtype || investment.type,
      name: investment.name,
      balanceCentavos: decimalToCentavos(investment.balance),
      currency: currencyOf(investment.currencyCode),
      holderDocumentHash: null,
      holderIsCompany: false,
      ...ratesOf(investment, rateType),
      rateType,
      dueDate: isoDateOnly(investment.dueDate),
      acquisitionDate: isoDateOnly(investment.purchaseDate),
      issuerName: issuerNameOf(investment.issuer),
      issuerCnpj: issuerCnpjOf(investment.issuerCNPJ),
    },
    "investments",
  );
}

function counterpartOf(
  transaction: PluggyTransaction,
): { type: "cpf" | "cnpj"; value: string } | null {
  // The counterpart is whoever is not this account: the receiver of a debit,
  // the payer of a credit.
  const participant =
    transaction.type === "DEBIT"
      ? transaction.paymentData?.receiver
      : transaction.paymentData?.payer;
  const document = participant?.documentNumber;
  if (!document?.value) {
    return null;
  }
  if (document.type !== "CPF" && document.type !== "CNPJ") {
    return null;
  }
  return { type: document.type === "CPF" ? "cpf" : "cnpj", value: document.value };
}

// An international purchase keeps the original amount and currency in
// `amount`/`currencyCode`; the ledger holds what left the account.
function amountOf(
  transaction: PluggyTransaction,
  accountCurrency: string,
): { amount: number; currency: string } {
  const currency = currencyOf(transaction.currencyCode);
  const converted = transaction.amountInAccountCurrency;
  if (currency === accountCurrency || !converted || !Number.isFinite(converted)) {
    return { amount: transaction.amount, currency };
  }
  const sign = transaction.amount < 0 ? -1 : 1;
  return { amount: sign * Math.abs(converted), currency: accountCurrency };
}

export function normalizeTransaction(
  transaction: PluggyTransaction,
  hasher: DocumentHasher,
  accountCurrency: string,
): NormalizedTransaction {
  const { amount, currency } = amountOf(transaction, accountCurrency);
  const counterpart = counterpartOf(transaction);
  const counterpartDocumentHash = counterpart ? hasher(counterpart.value) : null;
  return normalizeOrThrow(
    normalizedTransactionSchema,
    {
      providerTransactionId: transaction.id,
      providerAccountId: transaction.accountId,
      date: isoDateOnly(transaction.date),
      occurredAt: occurredAtOf(transaction.date),
      amountCentavos: decimalToCentavos(amount),
      currency,
      description: transaction.description,
      providerCategory: transaction.category ?? null,
      type: transaction.type === "CREDIT" ? "credit" : "debit",
      counterpartType: counterpart && counterpartDocumentHash ? counterpart.type : null,
      counterpartDocumentHash,
    },
    "transactions",
  );
}
