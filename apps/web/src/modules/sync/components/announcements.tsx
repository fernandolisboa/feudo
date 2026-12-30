"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

import { Button } from "@/ui/button";
import type { ActionState } from "@/lib/action-state";

import { t } from "../strings";

// An external store rather than state: an update made inside an action's
// transition would stay hidden until the action ends.
function createAnnouncementStore(): AnnouncementStore {
  let message = "";
  const listeners = new Set<() => void>();
  return {
    read: () => message,
    write(next) {
      message = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

type AnnouncementStore = {
  read: () => string;
  write: (next: string) => void;
  subscribe: (listener: () => void) => () => void;
};

const AnnouncementContext = createContext<AnnouncementStore | null>(null);

// Wraps the action itself, not an effect on its result: the success that
// removes a row unmounts the dialog before any effect could read it.
export function useAnnouncedAction<Args extends unknown[], State extends ActionState>(
  action: (...args: Args) => Promise<State>,
): (...args: Args) => Promise<State> {
  const store = useContext(AnnouncementContext);
  return useCallback(
    async (...args: Args) => {
      store?.write("");
      const result = await action(...args);
      if (result.status === "success") {
        store?.write(result.message);
      }
      return result;
    },
    [action, store],
  );
}

export function useClearAnnouncement<Args extends unknown[], Result>(
  action: (...args: Args) => Result,
): (...args: Args) => Result {
  const store = useContext(AnnouncementContext);
  return useCallback(
    (...args: Args) => {
      store?.write("");
      return action(...args);
    },
    [action, store],
  );
}

export function Announcements({ children }: { children: ReactNode }) {
  const [store] = useState(createAnnouncementStore);
  return (
    <AnnouncementContext value={store}>
      <div>
        {children}
        <AnnouncementRegion store={store} />
      </div>
    </AnnouncementContext>
  );
}

function AnnouncementRegion({ store }: { store: AnnouncementStore }) {
  const message = useSyncExternalStore(store.subscribe, store.read, store.read);
  return (
    // aria-live is spelled out: an open dialog hides everything outside it from
    // screen readers except elements carrying the attribute.
    <div role="status" aria-live="polite" className="action-announcement">
      {message === "" ? null : (
        <div className="border-border bg-card mt-4 flex items-center gap-3 rounded-lg border py-1 pr-1 pl-4">
          <p className="flex-1 py-2 text-[13px]">{message}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t.announcement.dismiss}
            onClick={() => {
              store.write("");
            }}
          >
            <X aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
