import { useCallback, useEffect, useRef, useState } from "react";

// A dialog closed while its action runs would take the error with it.
// `onOpenChange` is for what the member does (Esc, the X, an outside click);
// `setOpen` closes regardless, for success.
export function useHeldWhilePending(setOpen: (open: boolean) => void) {
  const pending = useRef(false);
  const onOpenChange = useCallback(
    (next: boolean) => {
      if (next || !pending.current) {
        setOpen(next);
      }
    },
    [setOpen],
  );
  const holdWhile = useCallback((isPending: boolean) => {
    pending.current = isPending;
  }, []);
  return { onOpenChange, holdWhile };
}

export function useDialogHeldWhilePending() {
  const [open, setOpen] = useState(false);
  return { open, setOpen, ...useHeldWhilePending(setOpen) };
}

export function useHoldDialog(holdWhile: (isPending: boolean) => void, isPending: boolean): void {
  useEffect(() => {
    holdWhile(isPending);
    return () => {
      holdWhile(false);
    };
  }, [holdWhile, isPending]);
}
