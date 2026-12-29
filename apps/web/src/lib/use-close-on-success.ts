import { useEffect, useRef } from "react";

import type { ActionState } from "./action-state";

// Closes the dialog when its form's action succeeds. An effect, because a form
// inside DialogContent must not set its parent's state while rendering. The
// answer already handled is remembered because a caller may pass a new callback
// on each render, which would otherwise close a dialog opened since.
export function useCloseOnSuccess(state: ActionState, onOpenChange: (open: boolean) => void): void {
  const handled = useRef<ActionState | null>(null);
  useEffect(() => {
    if (state.status === "success" && handled.current !== state) {
      handled.current = state;
      onOpenChange(false);
    }
  }, [state, onOpenChange]);
}
