import { z } from "zod";

export const CURRENT_HOUSEHOLD_PATH = "/api/household";

export const currentHouseholdAnswerSchema = z.object({
  householdId: z.string().nullable(),
  userId: z.string(),
  // Null when they could not be read.
  noticeKeys: z.array(z.string()).nullable(),
});

export type CurrentHouseholdAnswer = z.infer<typeof currentHouseholdAnswerSchema>;
