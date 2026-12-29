import type { ActionState } from "@/lib/action-state";

import type { HouseholdSession } from "./require-household-session";
import { t } from "./strings";
import { householdIdFormSchema } from "./validation";

// The id the screen was rendered for is only compared: another tab may have
// switched the active household since, and the scope stays the session's.
export function refuseStaleScreen(
  householdId: unknown,
  session: HouseholdSession,
): ActionState | null {
  const parsed = householdIdFormSchema.safeParse({ householdId });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  if (parsed.data.householdId !== session.householdId) {
    return { status: "error", message: t.errors.householdChanged };
  }
  return null;
}
