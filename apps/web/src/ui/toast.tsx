"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from "react";
import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";

import type { ActionState } from "@/lib/action-state";
import { Button } from "@/ui/button";

const en = { dismiss: "Dismiss message" };
const ptBR: typeof en = { dismiss: "Dispensar aviso" };
export const toastStrings = { en, ptBR };

const TOAST_ID = "announcement";

type ToastManager = ReturnType<typeof Toast.createToastManager>;

const ToastContext = createContext<{ manager: ToastManager; returnFocus: () => void } | null>(null);

// Wraps the action itself, not an effect on its result: the success that
// removes a row unmounts the dialog before any effect could read it.
export function useAnnouncedAction<Args extends unknown[], State extends ActionState>(
  action: (...args: Args) => Promise<State>,
): (...args: Args) => Promise<State> {
  const context = useContext(ToastContext);
  return useCallback(
    async (...args: Args) => {
      context?.manager.close();
      const result = await action(...args);
      if (result.status === "success") {
        context?.manager.add({
          id: TOAST_ID,
          description: result.message,
          onClose: context.returnFocus,
        });
      }
      return result;
    },
    [action, context],
  );
}

export function useClearAnnouncement<Args extends unknown[], Result>(
  action: (...args: Args) => Result,
): (...args: Args) => Result {
  const context = useContext(ToastContext);
  return useCallback(
    (...args: Args) => {
      context?.manager.close();
      return action(...args);
    },
    [action, context],
  );
}

export function Announcements({ children }: { children: ReactNode }) {
  const [manager] = useState(() => Toast.createToastManager());
  const wrapperRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const cameFromRef = useRef<HTMLElement>(null);

  // Base UI only restores focus after F6, so Tab into the message would end on body.
  const returnFocus = useCallback(() => {
    const viewport = viewportRef.current;
    const wrapper = wrapperRef.current;
    if (!wrapper || !viewport?.contains(document.activeElement)) {
      return;
    }
    const cameFrom = cameFromRef.current;
    if (cameFrom?.isConnected) {
      cameFrom.focus({ preventScroll: true });
      if (document.activeElement === cameFrom) {
        return;
      }
    }
    // Focusable only while it holds the focus: otherwise any click on the page would focus it.
    wrapper.tabIndex = -1;
    wrapper.focus({ preventScroll: true });
  }, []);
  const context = useMemo(() => ({ manager, returnFocus }), [manager, returnFocus]);

  // Focus moving within the message, or through the primitive's guards, is neither way in nor out.
  const isOutside = (element: EventTarget | null): element is HTMLElement =>
    element instanceof HTMLElement &&
    !element.hasAttribute("data-base-ui-focus-guard") &&
    !viewportRef.current?.contains(element);

  return (
    <ToastContext value={context}>
      <div
        ref={wrapperRef}
        className="outline-none"
        onBlur={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.removeAttribute("tabindex");
          }
        }}
      >
        {children}
        <Toast.Provider toastManager={manager} timeout={0}>
          {/* A status region, always mounted: an open dialog hides everything
              outside it from screen readers except elements that already carry
              aria-live. */}
          <Toast.Viewport
            ref={viewportRef}
            role="status"
            aria-label={undefined}
            className="toast-viewport"
            onFocus={(event: FocusEvent) => {
              if (isOutside(event.relatedTarget)) {
                cameFromRef.current = event.relatedTarget;
              }
            }}
            onBlur={(event: FocusEvent) => {
              if (isOutside(event.relatedTarget)) {
                cameFromRef.current = null;
              }
            }}
          >
            <ToastList />
          </Toast.Viewport>
        </Toast.Provider>
      </div>
    </ToastContext>
  );
}

function overlap(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// scroll-padding only acts when the browser scrolls to a newly focused element,
// and a message also appears over an element that already has the focus.
function useKeepFocusClear(shown: boolean, updateKey: number | undefined) {
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) {
      return;
    }
    let pressing = false;
    function scrollFocusClear() {
      const message = messageRef.current;
      const active = document.activeElement;
      if (
        !message ||
        !(active instanceof HTMLElement) ||
        !active.matches(":focus-visible") ||
        active.contains(message) ||
        message.contains(active)
      ) {
        return;
      }
      if (overlap(active.getBoundingClientRect(), message.getBoundingClientRect())) {
        active.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    }
    function scrollNewFocusClear() {
      if (!pressing) {
        scrollFocusClear();
      }
    }
    function startPress() {
      pressing = true;
    }
    function endPress() {
      pressing = false;
    }
    scrollFocusClear();
    // Not ended by pointerup: on touch the mousedown that focuses comes after it.
    const listeners = [
      ["focusin", scrollNewFocusClear],
      ["pointerdown", startPress],
      ["click", endPress],
      ["keydown", endPress],
      ["pointercancel", endPress],
    ] as const;
    for (const [type, listener] of listeners) {
      document.addEventListener(type, listener, true);
    }
    return () => {
      for (const [type, listener] of listeners) {
        document.removeEventListener(type, listener, true);
      }
    };
  }, [shown, updateKey]);
  return messageRef;
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => <Message key={toast.id} toast={toast} />);
}

function Message({ toast }: { toast: Toast.Root.ToastObject }) {
  const ref = useKeepFocusClear(toast.transitionStatus !== "ending", toast.updateKey);
  return (
    <Toast.Root
      ref={ref}
      toast={toast}
      swipeDirection={[]}
      // The primitive's "dialog" role would announce a message as a dialog.
      role="group"
      aria-modal={undefined}
      className="border-border bg-card mt-4 flex items-center gap-3 rounded-lg border py-1 pr-1 pl-4"
    >
      <Toast.Description className="flex-1 py-2 text-[13px]" />
      <Toast.Close
        aria-label={toastStrings.ptBR.dismiss}
        // The primitive hides it from screen readers until hovered or focused.
        aria-hidden={false}
        render={<Button type="button" variant="ghost" size="icon-sm" />}
      >
        <X aria-hidden />
      </Toast.Close>
    </Toast.Root>
  );
}
