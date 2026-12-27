import { z } from "zod";

import { institutionIdSchema } from "../institutions/institution";
import { INSTITUTIONS } from "../institutions/institutions";
import { citationSchema, isoDateSchema, reviewPredatesEvidence } from "../reference-data/review";

import { ACCOUNT_TYPES, type AccountType } from "./account-types";
import {
  BANK_PROFILE_CRITERIA,
  BANK_PROFILE_SCORE_MAX,
  BANK_PROFILE_SCORE_MIN,
  type BankProfileCriterion,
} from "./criteria";

// evidence and reason are the English review record; summaryPtBr says the
// same in the shipped locale, for the bank page, and changes with them.
const criterionSchema = z
  .discriminatedUnion("status", [
    z.object({
      status: z.literal("scored"),
      score: z.int().min(BANK_PROFILE_SCORE_MIN).max(BANK_PROFILE_SCORE_MAX),
      evidence: z.string().trim().min(1),
      summaryPtBr: z.string().trim().min(1),
      citations: z.array(citationSchema).min(1),
      reviewedAt: isoDateSchema,
    }),
    z.object({
      status: z.literal("insufficient-evidence"),
      reason: z.string().trim().min(1),
      summaryPtBr: z.string().trim().min(1),
      citations: z.array(citationSchema).min(1).optional(),
      reviewedAt: isoDateSchema,
    }),
  ])
  .refine((entry) => !reviewPredatesEvidence(entry.reviewedAt, entry.citations), {
    message: "reviewedAt is earlier than a citation's checkedAt",
    path: ["reviewedAt"],
  });

const criteriaShape = Object.fromEntries(
  BANK_PROFILE_CRITERIA.map((criterion) => [criterion, criterionSchema]),
) as Record<BankProfileCriterion, typeof criterionSchema>;

// Account types (ADR-0006 amendment 2026-10-16): a household filter, not a
// quality score, so each entry carries no score, only whether the bank
// offers the type. evidence/summaryPtBr/citations/reviewedAt follow the
// same review-record rules as a criterion; conditionPtBr is an optional
// short chip for a condition worth flagging on the bank page.
const accountTypeEntrySchema = z
  .discriminatedUnion("status", [
    z.object({
      status: z.literal("offered"),
      conditionPtBr: z.string().trim().min(1).optional(),
      evidence: z.string().trim().min(1),
      summaryPtBr: z.string().trim().min(1),
      citations: z.array(citationSchema).min(1),
      reviewedAt: isoDateSchema,
    }),
    z.object({
      status: z.literal("not-offered"),
      conditionPtBr: z.string().trim().min(1).optional(),
      evidence: z.string().trim().min(1),
      summaryPtBr: z.string().trim().min(1),
      citations: z.array(citationSchema).min(1),
      reviewedAt: isoDateSchema,
    }),
    z.object({
      status: z.literal("not-found"),
      conditionPtBr: z.string().trim().min(1).optional(),
      evidence: z.string().trim().min(1),
      summaryPtBr: z.string().trim().min(1),
      citations: z.array(citationSchema).min(1).optional(),
      reviewedAt: isoDateSchema,
    }),
  ])
  .refine((entry) => !reviewPredatesEvidence(entry.reviewedAt, entry.citations), {
    message: "reviewedAt is earlier than a citation's checkedAt",
    path: ["reviewedAt"],
  });

const accountTypesShape = Object.fromEntries(
  ACCOUNT_TYPES.map((type) => [type, accountTypeEntrySchema]),
) as Record<AccountType, typeof accountTypeEntrySchema>;

const positiveCentavosSchema = z.int().positive().nullable();

const cardWaiverSchema = z
  .object({
    minMonthlySpendCentavos: positiveCentavosSchema,
    minInvestedCentavos: positiveCentavosSchema,
    discountPercent: z.int().min(1).max(100),
  })
  .refine(
    (waiver) => waiver.minMonthlySpendCentavos !== null || waiver.minInvestedCentavos !== null,
    { message: "a waiver needs at least one minimum" },
  );

// Bank pricing (ADR-0006 amendment 2026-12-27): the BCB standardized package I
// and one reference card per bank, reviewed under the same rules as a criterion.
const pricingSchema = z
  .object({
    basicPackage: z.object({ monthlyFeeCentavos: z.int().min(0) }).nullable(),
    basicPackageNotePtBr: z.string().trim().min(1).optional(),
    card: z.object({
      name: z.string().trim().min(1),
      annualFeeCentavos: z.int().min(0),
      waivers: z.array(cardWaiverSchema),
      notePtBr: z.string().trim().min(1).optional(),
    }),
    evidence: z.string().trim().min(1),
    summaryPtBr: z.string().trim().min(1),
    citations: z.array(citationSchema).min(1),
    reviewedAt: isoDateSchema,
  })
  .refine((entry) => !reviewPredatesEvidence(entry.reviewedAt, entry.citations), {
    message: "reviewedAt is earlier than a citation's checkedAt",
    path: ["reviewedAt"],
  });

export const bankProfileSchema = z.object({
  institutionId: institutionIdSchema,
  criteria: z.strictObject(criteriaShape),
  accountTypes: z.strictObject(accountTypesShape),
  pricing: pricingSchema.optional(),
});

export const bankProfilesDatasetSchema = z
  .object({
    version: z.literal(1),
    profiles: z.array(bankProfileSchema),
  })
  .superRefine((dataset, ctx) => {
    const known = new Set(INSTITUTIONS.map((institution) => institution.id));
    const seen = new Set<string>();
    dataset.profiles.forEach((profile, index) => {
      const path = ["profiles", index, "institutionId"];
      if (!known.has(profile.institutionId)) {
        ctx.addIssue({
          code: "custom",
          message: `unknown institution "${profile.institutionId}"`,
          path,
        });
      }
      if (seen.has(profile.institutionId)) {
        ctx.addIssue({
          code: "custom",
          message: `duplicate profile "${profile.institutionId}"`,
          path,
        });
      }
      seen.add(profile.institutionId);
      if (profile.accountTypes.joint.status === "offered" && profile.pricing === undefined) {
        ctx.addIssue({
          code: "custom",
          message: `"${profile.institutionId}" offers a joint account but no pricing`,
          path: ["profiles", index, "pricing"],
        });
      }
    });
    for (const id of known) {
      if (!seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: `institution "${id}" has no profile`,
          path: ["profiles"],
        });
      }
    }
  });

export type BankProfile = z.infer<typeof bankProfileSchema>;
export type BankProfileCriterionEntry = BankProfile["criteria"][BankProfileCriterion];
export type BankProfileAccountTypeEntry = BankProfile["accountTypes"][AccountType];
export type BankPricing = NonNullable<BankProfile["pricing"]>;
export type BankProfilesDatasetInput = z.input<typeof bankProfilesDatasetSchema>;

export function parseBankProfilesDataset(raw: unknown): readonly BankProfile[] {
  return bankProfilesDatasetSchema.parse(raw).profiles;
}
