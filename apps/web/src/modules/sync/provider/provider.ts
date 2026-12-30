import { z } from "zod";

import { RATE_TYPES, type RateType } from "@feudo/core";

import type { Outcome } from "@/lib/outcome";

export const ACCOUNT_TYPES = ["checking", "savings", "credit_card", "investment"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export { RATE_TYPES, type RateType };

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);

// The two shapes every provider payload is normalized into before anything
// else touches it (ADR-0005); investment positions are accounts of type
// "investment", not a third shape.
export const normalizedAccountSchema = z.object({
  providerAccountId: z.string().min(1),
  providerItemId: z.string().min(1),
  type: z.enum(ACCOUNT_TYPES),
  productType: z.string().min(1).nullable(),
  name: z.string().min(1),
  balanceCentavos: z.number().int(),
  currency: currencySchema,
  holderDocumentHash: z.string().min(1).nullable(),
  holderIsCompany: z.boolean(),
  ratePpm: z.number().int().nullable(),
  spreadPpm: z.number().int().nullable(),
  rateType: z.enum(RATE_TYPES).nullable(),
  dueDate: isoDateSchema.nullable(),
  acquisitionDate: isoDateSchema.nullable(),
  issuerName: z.string().min(1).nullable(),
  issuerCnpj: z
    .string()
    .regex(/^\d{14}$/)
    .nullable(),
});
export type NormalizedAccount = z.infer<typeof normalizedAccountSchema>;

export const normalizedTransactionSchema = z.object({
  providerTransactionId: z.string().min(1),
  providerAccountId: z.string().min(1),
  date: isoDateSchema,
  occurredAt: z.date().nullable(),
  amountCentavos: z.number().int(),
  currency: currencySchema,
  description: z.string(),
  providerCategory: z.string().nullable(),
  type: z.enum(["credit", "debit"]),
  counterpartType: z.enum(["cpf", "cnpj"]).nullable(),
  counterpartDocumentHash: z.string().min(1).nullable(),
});
export type NormalizedTransaction = z.infer<typeof normalizedTransactionSchema>;

// Shared with the sync service (service.ts's MIN_CONNECTION_SLICE_MS): a
// connection with less time than one request timeout left on the run's
// clock is not worth starting.
export const PROVIDER_REQUEST_TIMEOUT_MS = 15_000;

export type ProviderCredentials = { clientId: string; clientSecret: string };

export type ProviderConnection = {
  providerItemId: string;
  institutionName: string;
  institutionProviderId: string;
  lastUpdatedAt: Date | null;
  needsReauthorization: boolean;
  // The provider is still reading the bank: what it lists now can be partial.
  isUpdating: boolean;
};

export type TransactionsAccount = Pick<NormalizedAccount, "providerAccountId" | "currency">;

export class ProviderUnavailableError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(`Data provider unavailable: ${message}`);
    this.name = "ProviderUnavailableError";
    this.status = status;
  }
}

export class ProviderResponseShapeError extends Error {
  readonly endpoint: string;
  // Which parts of the payload did not match, as field paths and validation
  // codes. Never a value: what the provider sends under these fields is the
  // household's own financial data and belongs in no log.
  readonly fields: readonly string[];

  constructor(endpoint: string, fields: readonly string[] = []) {
    super(`Data provider response for ${endpoint} did not match the expected shape`);
    this.name = "ProviderResponseShapeError";
    this.endpoint = endpoint;
    this.fields = fields;
  }
}

// A listing that still offers more pages once MAX_PAGES is reached: returning
// what was read so far would store a truncated window and never ask for the
// rest again, so both paginators throw instead of silently truncating.
export class ProviderListingTooLongError extends Error {
  readonly endpoint: string;

  constructor(endpoint: string) {
    super(`Data provider listing for ${endpoint} exceeded the page cap`);
    this.name = "ProviderListingTooLongError";
    this.endpoint = endpoint;
  }
}

// Thrown by a provider client when a read is cut short by the run's own
// AbortSignal (the sync job's deadline), as opposed to a per-request timeout
// or an outage: the service resumes this connection next run instead of
// treating it as a provider failure.
export class ProviderReadAbortedError extends Error {
  readonly endpoint: string;

  constructor(endpoint: string) {
    super(`Data provider read for ${endpoint} was aborted by the run deadline`);
    this.name = "ProviderReadAbortedError";
    this.endpoint = endpoint;
  }
}

// An endpoint or collection name, as logged: the rest of a provider path is
// an item id, which belongs in no log (used by both the Pluggy client and
// the sync service's own failure logging).
export function endpointCollection(endpoint: string): string {
  return endpoint.split("/")[0] ?? "";
}

export type DescribeConnectionOutcome = Outcome<{ connection: ProviderConnection }, "not_found">;

// One authenticated session against the provider, for the reads
// ADR-0005 names plus the "which institution is this item" read the wizard
// needs before it creates a connection. Reading is all Feudo does: the
// provider owns when a connection is re-read from the bank (ADR-0005).
// Every method may throw ProviderUnavailableError (an outage or a rejected
// request), ProviderResponseShapeError (a payload Feudo cannot read),
// ProviderListingTooLongError (a listing with more pages than the paginator
// caps at) or, when authenticate() was given a signal, ProviderReadAbortedError
// (the run's own deadline cut the read short). Together, listAccounts and
// listInvestmentPositions must return every account still open on the item:
// sync closes whatever they leave out (ADR-0005, 2026-10-22).
export interface ProviderClient {
  describeConnection(providerItemId: string): Promise<DescribeConnectionOutcome>;
  listAccounts(providerItemId: string): Promise<NormalizedAccount[]>;
  listInvestmentPositions(providerItemId: string): Promise<NormalizedAccount[]>;
  listTransactionsSince(
    account: TransactionsAccount,
    sinceISODate: string,
  ): Promise<NormalizedTransaction[]>;
  listTransactionsCreatedSince(
    account: TransactionsAccount,
    since: Date,
  ): Promise<NormalizedTransaction[]>;
  findTransactions(
    account: TransactionsAccount,
    providerTransactionIds: string[],
  ): Promise<NormalizedTransaction[]>;
}

export type AuthenticateOutcome = Outcome<{ client: ProviderClient }, "invalid_credentials">;

export interface DataProvider {
  readonly name: "pluggy" | "fake";
  // `signal`, when given, is the sync run's own deadline (ADR-0005): every
  // read the returned client performs for the rest of the run honours it.
  authenticate(
    credentials: ProviderCredentials,
    options?: { signal?: AbortSignal },
  ): Promise<AuthenticateOutcome>;
}
