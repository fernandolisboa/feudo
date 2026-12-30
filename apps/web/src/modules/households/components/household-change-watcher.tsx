"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

import { isBrowserOffline } from "@/lib/offline-writes";

import { CURRENT_HOUSEHOLD_PATH, currentHouseholdAnswerSchema } from "../current-household-answer";

const MIN_INTERVAL_MS = 2_000;

// A failure answers nothing: this check only ever saves the person a reload.
async function askCurrentHousehold(): Promise<string | null | undefined> {
  try {
    const response = await fetch(CURRENT_HOUSEHOLD_PATH, { cache: "no-store" });
    if (!response.ok) {
      return undefined;
    }
    return currentHouseholdAnswerSchema.safeParse(await response.json()).data?.householdId;
  } catch {
    return undefined;
  }
}

// The shared layout is not rendered again on in-app navigation, so a household
// switched, deleted or left elsewhere would keep its name over another's data.
export function HouseholdChangeWatcher({ householdId }: { householdId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const route = `${pathname}?${useSearchParams().toString()}`;
  const renderedId = useRef(householdId);
  const refreshedFor = useRef<string | null | undefined>(undefined);
  const lastAskedAt = useRef(-Infinity);
  const asking = useRef(false);
  const lastRoute = useRef(route);
  const postponed = useRef<ReturnType<typeof setTimeout>>(undefined);

  const check = useCallback(
    async function checkNow() {
      if (isBrowserOffline()) {
        return;
      }
      const remaining = lastAskedAt.current + MIN_INTERVAL_MS - Date.now();
      if (asking.current || remaining > 0) {
        // A request can outlast the window, and a zero delay would then spin.
        postponed.current ??= setTimeout(
          () => {
            postponed.current = undefined;
            if (document.visibilityState === "visible") {
              void checkNow();
            }
          },
          remaining > 0 ? remaining : MIN_INTERVAL_MS,
        );
        return;
      }
      asking.current = true;
      lastAskedAt.current = Date.now();
      const answered = await askCurrentHousehold();
      asking.current = false;
      if (answered === renderedId.current) {
        refreshedFor.current = undefined;
        return;
      }
      if (answered === undefined || answered === refreshedFor.current) {
        return;
      }
      refreshedFor.current = answered;
      router.refresh();
    },
    [router],
  );

  useEffect(
    () => () => {
      clearTimeout(postponed.current);
      postponed.current = undefined;
    },
    [],
  );

  useEffect(() => {
    if (renderedId.current !== householdId) {
      renderedId.current = householdId;
      refreshedFor.current = undefined;
    }
  }, [householdId]);

  useEffect(() => {
    if (lastRoute.current !== route) {
      lastRoute.current = route;
      void check();
    }
  }, [route, check]);

  useEffect(() => {
    function checkWhenVisible(): void {
      if (document.visibilityState === "visible") {
        void check();
      }
    }
    document.addEventListener("visibilitychange", checkWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", checkWhenVisible);
    };
  }, [check]);

  return null;
}
