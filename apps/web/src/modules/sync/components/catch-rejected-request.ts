import { unstable_rethrow } from "next/navigation";

import type { ActionState } from "@/lib/action-state";

import { t } from "../strings";

type ErrorState = { status: "error"; message: string };

type FormAction<State> = (previous: State, formData: FormData) => Promise<State>;

// A rejected request (network drop, timeout) would otherwise reach the error
// boundary and take what was typed with it.
export function catchRejectedRequest<State extends ActionState>(
  action: FormAction<State>,
): (previous: State, formData: FormData) => Promise<State | ErrorState> {
  return async (previous, formData) => {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      return { status: "error", message: t.errors.requestFailed };
    }
  };
}
