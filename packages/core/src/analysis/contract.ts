import { z } from "zod";

import { institutionIdSchema } from "../institutions/institution";
import { isYearMonth } from "../ledger/year-month";

export const analysisFactSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_]+(\.[a-z0-9_]+)*$/),
  label: z.string().trim().min(1).max(200),
  value: z.string().trim().min(1).max(600),
});

export type AnalysisFact = z.infer<typeof analysisFactSchema>;

export const ANALYSIS_KINDS = ["monthly", "on_demand"] as const;

export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

export const bankOptionSchema = z.object({
  id: institutionIdSchema,
  name: z.string().trim().min(1),
});

export type BankOption = z.infer<typeof bankOptionSchema>;

const bankOptionsSchema = z.array(bankOptionSchema).max(20);

export const analysisInputSchema = z
  .object({
    kind: z.enum(ANALYSIS_KINDS),
    month: z.string().refine(isYearMonth, { message: "Expected a YYYY-MM month" }),
    monthLabel: z.string().trim().min(1).max(60),
    facts: z.array(analysisFactSchema).min(1).max(250),
    // Absent on inputs stored before analyst-v3.
    bankOptions: bankOptionsSchema.optional(),
    banksInUse: bankOptionsSchema.optional(),
  })
  .superRefine((input, ctx) => {
    const seen = new Set<string>();
    input.facts.forEach((fact, index) => {
      if (seen.has(fact.key)) {
        ctx.addIssue({
          code: "custom",
          message: `duplicate fact key "${fact.key}"`,
          path: ["facts", index, "key"],
        });
      }
      seen.add(fact.key);
    });
  });

export type AnalysisInput = z.infer<typeof analysisInputSchema>;

const prose = (max: number) => z.string().trim().min(1).max(max);

const citedKeysSchema = z.array(z.string().trim().min(1)).min(1).max(40);

export const bankChoiceSchema = z.object({
  bank: institutionIdSchema,
  verdict: prose(400),
  reasons: z.array(prose(500)).min(1).max(4),
  counterArgument: prose(900),
  runnerUp: z.object({ bank: institutionIdSchema, wouldWinIf: prose(500) }).nullable(),
  confirmAtBranch: z.array(prose(300)).min(1).max(5),
  citedKeys: citedKeysSchema,
});

export type BankChoice = z.infer<typeof bankChoiceSchema>;

// Readings stored by analyst-v1 have neither `summary` nor `banks`; `banks` is
// analyst-v2's and `bankChoice` replaced it in analyst-v3, so all three stay
// optional on the way out of the database.
export const analysisOutputSchema = z.object({
  summary: prose(400).optional(),
  reading: prose(2400),
  banks: prose(1200).optional(),
  bankChoice: bankChoiceSchema.nullable().optional(),
  tradeOffs: z.array(prose(700)).min(1).max(4),
  counterArgument: prose(900),
  citedKeys: citedKeysSchema,
});

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;

// What a fresh answer to the current prompt (analyst-v3) must contain.
export const currentAnalysisOutputSchema = analysisOutputSchema.required({
  summary: true,
  bankChoice: true,
});
