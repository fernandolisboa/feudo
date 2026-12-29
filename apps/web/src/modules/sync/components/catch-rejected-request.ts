import { unstable_rethrow } from "next/navigation";

import type { SyncFormState } from "../form-state";
import { t } from "../strings";

type FormAction = (previous: SyncFormState, formData: FormData) => Promise<SyncFormState>;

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
