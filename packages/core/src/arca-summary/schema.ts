import { z } from "zod";

import type { ProductSubcategoryId } from "../ledger/categories/taxonomy";
import { isYearMonth } from "../ledger/year-month";

export const ARCA_SUMMARY_FORMAT = "feudo-arca-summary";
export const ARCA_SUMMARY_VERSION = 1;

// Pinned rather than derived from the taxonomy: another app reads this list,
// so a new income subcategory has to be a decision about the format (ADR-0015).
export const ARCA_INCOME_CATEGORIES = [
  "income.salary",
  "income.self-employed",
  "income.profit-distribution",
  "income.benefits",
  "income.yields",
  "income.rent-received",
  "income.other",
] as const satisfies readonly ProductSubcategoryId[];

export type ArcaIncomeCategory = (typeof ARCA_INCOME_CATEGORIES)[number];

const positionSchema = z.strictObject({
  reference: z.string().min(1),
  kind: z.enum(["cash", "investment"]),
  productType: z.string().nullable(),
  institution: z.string().nullable(),
  name: z.string().nullable(),
  balanceMinor: z.int().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
  readOn: z.iso.date(),
  joint: z.boolean(),
});

const incomeSchema = z.strictObject({
  category: z.enum(ARCA_INCOME_CATEGORIES),
  monthlyAverageMinor: z.int().positive(),
  currency: z.literal("BRL"),
  months: z.array(z.string().refine(isYearMonth)).min(1).max(6),
});

export const arcaSummarySchema = z.strictObject({
  format: z.literal(ARCA_SUMMARY_FORMAT),
  version: z.literal(ARCA_SUMMARY_VERSION),
  generatedAt: z.iso.datetime(),
  positions: z.array(positionSchema),
  incomes: z.array(incomeSchema),
});

export type ArcaSummary = z.infer<typeof arcaSummarySchema>;
export type ArcaPosition = ArcaSummary["positions"][number];
export type ArcaIncome = ArcaSummary["incomes"][number];
