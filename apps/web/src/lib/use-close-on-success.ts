import { useEffect } from "react";

import type { ActionState } from "./action-state";

// Closes the dialog when its form's action succeeds. An effect, because a form
// inside DialogContent must not set its parent's state while rendering.
// `onOpenChange` must be stable, or each render would close the dialog again.
export function useCloseOnSuccess(state: ActionState, onOpenChange: (open: boolean) => void): void {
  useEffect(() => {
    if (state.status === "success") {
      onOpenChange(false);
    }
  }, [state, onOpenChange]);
}
