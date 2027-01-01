import { z } from "zod";

import { calendarDateSchema } from "@/lib/calendar-date";

export const ACCOUNT_LABELS = ["individual", "shared"] as const;
export const SHARED_KINDS = ["joint", "shared"] as const;
export type SharedKind = (typeof SHARED_KINDS)[number];

export const normalizeProviderItemId = (value: string) => value.trim().toLowerCase();

const providerItemIdSchema = z.string().transform(normalizeProviderItemId).pipe(z.uuid());
const idSchema = z.string().trim().min(1).max(64);

export const INSTITUTION_NAME_MAX_LENGTH = 80;

// The bank name the member typed, if any: blank is absent, so a caller that
// left it out falls back to whatever the provider reports (service.ts). The
// preprocess step runs before `.optional()`, which is what keeps the field
// optional in the inferred type instead of a required `string | undefined`.
const optionalInstitutionNameSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim().length === 0 ? undefined : value),
  z.string().trim().max(INSTITUTION_NAME_MAX_LENGTH).optional(),
);

// The box ticked after being told an account is one already here: add it
// leaving out what this household counts, or move it although it is there. It
// says which question was answered, since the accounts are read again on every
// submit.
const CONFIRMATIONS = ["leaveOut", "move"] as const;
const confirmationSchema = z.enum(CONFIRMATIONS).optional();
export type Confirmation = (typeof CONFIRMATIONS)[number];

export const connectProviderFormSchema = z.object({
  consentId: idSchema,
  clientId: z.string().trim().min(1).max(200),
  clientSecret: z.string().trim().min(1).max(500),
  providerItemId: providerItemIdSchema,
  institutionName: optionalInstitutionNameSchema,
  confirmation: confirmationSchema,
});
export type ConnectProviderFormInput = z.infer<typeof connectProviderFormSchema>;

export const addConnectionFormSchema = z.object({
  providerItemId: providerItemIdSchema,
  institutionName: optionalInstitutionNameSchema,
  confirmation: confirmationSchema,
});
export type AddConnectionFormInput = z.infer<typeof addConnectionFormSchema>;

export const connectionIdFormSchema = z.object({
  connectionId: idSchema,
});

export const replaceConnectionItemFormSchema = z.object({
  connectionId: idSchema,
  providerItemId: providerItemIdSchema,
});
export type ReplaceConnectionItemFormInput = z.infer<typeof replaceConnectionItemFormSchema>;

export const renameConnectionFormSchema = z.object({
  connectionId: idSchema,
  institutionName: z.string().trim().min(1).max(INSTITUTION_NAME_MAX_LENGTH),
});
export type RenameConnectionFormInput = z.infer<typeof renameConnectionFormSchema>;

export const relabelAccountFormSchema = z.discriminatedUnion("label", [
  z.object({
    accountId: idSchema,
    label: z.literal("shared"),
    sharedSince: calendarDateSchema,
    kind: z.enum(SHARED_KINDS),
    memberIds: z.array(idSchema),
  }),
  z.object({ accountId: idSchema, label: z.literal("individual") }),
]);
export type RelabelAccountFormInput = z.infer<typeof relabelAccountFormSchema>;

export const moveAccountFormSchema = z.object({
  accountId: idSchema,
  householdId: idSchema,
  confirmation: confirmationSchema,
});
export type MoveAccountFormInput = z.infer<typeof moveAccountFormSchema>;

export const accountPairFormSchema = z.object({
  accountId: idSchema,
  otherAccountId: idSchema,
});

export type AccountPairFormInput = z.infer<typeof accountPairFormSchema>;

export const accountIdFormSchema = z.object({ accountId: idSchema });
