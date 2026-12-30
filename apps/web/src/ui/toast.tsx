"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";

import type { ActionState } from "@/lib/action-state";
import { Button } from "@/ui/button";

const en = { dismiss: "Dismiss message" };
const ptBR: typeof en = { dismiss: "Dispensar aviso" };
export const toastStrings = { en, ptBR };

const TOAST_ID = "announcement";

type ToastManager = ReturnType<typeof Toast.createToastManager>;

const ToastContext = createContext<ToastManager | null>(null);

// Wraps the action itself, not an effect on its result: the success that
// removes a row unmounts the dialog before any effect could read it.
export function useAnnouncedAction<Args extends unknown[], State extends ActionState>(
  action: (...args: Args) => Promise<State>,
): (...args: Args) => Promise<State> {
  const manager = useContext(ToastContext);
  return useCallback(
    async (...args: Args) => {
      manager?.close();
      const result = await action(...args);
      if (result.status === "success") {
        manager?.add({ id: TOAST_ID, description: result.message });
      }
      return result;
    },
    [action, manager],
  );
}

export function useClearAnnouncement<Args extends unknown[], Result>(
  action: (...args: Args) => Result,
): (...args: Args) => Result {
  const manager = useContext(ToastContext);
  return useCallback(
    (...args: Args) => {
      manager?.close();
      return action(...args);
    },
    [action, manager],
  );
}

export function Announcements({ children }: { children: ReactNode }) {
  const [manager] = useState(() => Toast.createToastManager());
  return (
    <ToastContext value={manager}>
      <div>
        {children}
        <Toast.Provider toastManager={manager} timeout={0}>
          {/* A status region, always mounted: an open dialog hides everything
              outside it from screen readers except elements that already carry
              aria-live. */}
          <Toast.Viewport role="status" aria-label={undefined} className="toast-viewport">
            <ToastList />
          </Toast.Viewport>
        </Toast.Provider>
      </div>
    </ToastContext>
  );
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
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
  ));
}
