import { useEffect, useRef, type FocusEvent } from "react";

// A control disabled while its change saves loses keyboard focus to the body;
// this hands it back when the save ends. Spread `onFocus` on a wrapper.
export function useKeepFocus(isPending: boolean) {
  const lastFocused = useRef<HTMLElement | null>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !isPending) {
      const target = lastFocused.current;
      if (target?.isConnected && document.activeElement === document.body)
        target.focus({ preventScroll: true });
    }
    wasPending.current = isPending;
  }, [isPending]);

  return (event: FocusEvent<HTMLElement>) => {
    // Focus inside a portal (an open select) bubbles here too, and is gone once it closes.
    if (event.currentTarget.contains(event.target)) lastFocused.current = event.target;
  };
}
