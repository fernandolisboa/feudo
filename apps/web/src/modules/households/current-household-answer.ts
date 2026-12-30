import { z } from "zod";

export const CURRENT_HOUSEHOLD_PATH = "/api/household";

export const currentHouseholdAnswerSchema = z.object({ householdId: z.string().nullable() });

export type CurrentHouseholdAnswer = z.infer<typeof currentHouseholdAnswerSchema>;
