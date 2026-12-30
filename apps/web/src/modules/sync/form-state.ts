import type { ActionState } from "@/lib/action-state";

export type SyncFormState =
  | Exclude<ActionState, { status: "error" }>
  // similarItemId: the Item ID the member can add anyway, by confirming.
  | { status: "error"; message: string; field?: "providerItemId"; similarItemId?: string };
