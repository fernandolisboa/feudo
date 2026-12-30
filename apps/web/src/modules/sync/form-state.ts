import type { ActionState } from "@/lib/action-state";

// What ticking the box means: "separate", they are other accounts; "leaveOut",
// add the connection and leave the repeated ones out.
export type Confirmation = "separate" | "leaveOut";

export type SyncFormState =
  | Exclude<ActionState, { status: "error" }>
  | {
      status: "error";
      message: string;
      field?: "providerItemId";
      // The Item ID the member can add anyway, by confirming.
      confirmable?: { itemId: string; confirmation: Confirmation };
    };

export type MoveFormState =
  | Exclude<ActionState, { status: "error" }>
  // repeatedIn: the household the member can move it to anyway, by confirming.
  | { status: "error"; message: string; repeatedIn?: string };
