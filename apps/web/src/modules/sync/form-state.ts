import type { ActionState } from "@/lib/action-state";

export type SyncFormState =
  | Exclude<ActionState, { status: "error" }>
  | { status: "error"; message: string; field?: "providerItemId" };
