import { unstable_rethrow } from "next/navigation";

import type { ActionState } from "@/lib/action-state";

import { t } from "../strings";

type FormAction = (previous: ActionState, formData: FormData) => Promise<ActionState>;

// A rejected request (network drop, timeout) would otherwise reach the error
// boundary and take what was typed with it.
export function catchRejectedRequest(action: FormAction): FormAction {
  return async (previous, formData) => {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      return { status: "error", message: t.errors.requestFailed };
    }
  };
}
