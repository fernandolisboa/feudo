import { z } from "zod";

// Only the fields the normalizer reads; every object is `.loose()` so a new
// field on Pluggy's side never breaks a sync. Dates arrive as ISO strings.
const isoDateTime = z.string().min(1);

export const pluggyAuthResponseSchema = z.object({ apiKey: z.string().min(1) }).loose();

export const pluggyItemSchema = z
  .object({
    id: z.string().min(1),
    connector: z.object({ id: z.number().int(), name: z.string().min(1) }).loose(),
    status: z.string(),
    lastUpdatedAt: isoDateTime.nullable(),
  })
  .loose();
export type PluggyItem = z.infer<typeof pluggyItemSchema>;

export const pluggyAccountSchema = z
  .object({
    id: z.string().min(1),
    itemId: z.string().min(1),
    type: z.enum(["BANK", "CREDIT"]),
    subtype: z.string().min(1),
    name: z.string().min(1),
    marketingName: z.string().nullable().optional(),
    balance: z.number(),
    currencyCode: z.string().min(1),
    taxNumber: z.string().nullable().optional(),
  })
  .loose();
export type PluggyAccount = z.infer<typeof pluggyAccountSchema>;

export const pluggyInvestmentSchema = z
  .object({
    id: z.string().min(1),
    itemId: z.string().min(1),
    type: z.string().min(1),
    subtype: z.string().nullable().optional(),
    name: z.string().min(1),
    balance: z.number(),
    currencyCode: z.string().min(1),
    rate: z.number().nullable().optional(),
    rateType: z.string().nullable().optional(),
    fixedAnnualRate: z.number().nullable().optional(),
    dueDate: isoDateTime.nullable().optional(),
    purchaseDate: isoDateTime.nullable().optional(),
    issueDate: isoDateTime.nullable().optional(),
    status: z.string().nullable().optional(),
    owner: z.string().nullable().optional(),
    // Enrichment only: a value of the wrong kind is dropped, never fails the sync.
    issuer: z.string().nullable().optional().catch(null),
    issuerCNPJ: z.string().nullable().optional().catch(null),
  })
  .loose();
export type PluggyInvestment = z.infer<typeof pluggyInvestmentSchema>;

// Pluggy sends null, not an absent key, for a counterpart it does not have:
// a card purchase or a fee has no payer and no receiver, and a transfer from
// an account whose owner it could not read has no document number.
const documentSchema = z
  .object({
    value: z.string().nullable().optional(),
    // Any string, not an enum: the counterpart is enrichment Feudo can live
    // without, and refusing a document type nobody listed would cost the whole
    // connection's sync. The normalizer keeps CPF and CNPJ and drops the rest.
    type: z.string().nullable().optional(),
  })
  .loose();

const participantSchema = z
  .object({ documentNumber: documentSchema.nullable().optional() })
  .loose();

export const pluggyTransactionSchema = z
  .object({
    id: z.string().min(1),
    accountId: z.string().min(1),
    date: isoDateTime,
    description: z.string(),
    type: z.enum(["DEBIT", "CREDIT"]),
    amount: z.number(),
    currencyCode: z.string().min(1),
    amountInAccountCurrency: z.number().nullable().optional(),
    category: z.string().nullable().optional(),
    paymentData: z
      .object({
        payer: participantSchema.nullable().optional(),
        receiver: participantSchema.nullable().optional(),
      })
      .loose()
      .nullable()
      .optional(),
  })
  .loose();
export type PluggyTransaction = z.infer<typeof pluggyTransactionSchema>;

// The cursor-paginated shape Pluggy's /v2 listings answer with: `next` is a
// ready-made query string for the following page, and null, or absent, on the
// last one. An empty string is neither: it would read as the end of a listing
// the provider is in fact still offering, and a walk that stops early is a
// permanent gap in the ledger rather than a failure anyone would see.
export function pluggyCursorPageSchema<Item extends z.ZodType>(item: Item) {
  return z
    .object({
      results: z.array(item),
      next: z.string().min(1).nullable().optional(),
    })
    .loose();
}

export function pluggyPageSchema<Item extends z.ZodType>(item: Item) {
  return z
    .object({
      results: z.array(item),
      page: z.number().int(),
      totalPages: z.number().int(),
    })
    .loose();
}
