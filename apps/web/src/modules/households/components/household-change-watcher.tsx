"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

import { isBrowserOffline } from "@/lib/offline-writes";

import { CURRENT_HOUSEHOLD_PATH, currentHouseholdAnswerSchema } from "../current-household-answer";

const MIN_INTERVAL_MS = 2_000;

const SIGNED_OUT = "signed-out";

function screenState(userId: string, householdId: string | null): string {
  return JSON.stringify([userId, householdId]);
}

// A failure answers nothing: this check only ever saves the person a reload.
async function askCurrentState(): Promise<string | undefined> {
  try {
    const response = await fetch(CURRENT_HOUSEHOLD_PATH, { cache: "no-store" });
    if (response.status === 401) {
      return SIGNED_OUT;
    }
    if (!response.ok) {
      return undefined;
    }
    const answer = currentHouseholdAnswerSchema.safeParse(await response.json()).data;
    return answer ? screenState(answer.userId, answer.householdId) : undefined;
  } catch {
    return undefined;
  }
}

// The shared layout is not rendered again on in-app navigation, so a household
// switched, deleted or left elsewhere would keep its name over another's data,
// and so would another person signing in on this browser.
export function HouseholdChangeWatcher({
  householdId,
  userId,
}: {
  householdId: string;
  userId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const route = `${pathname}?${useSearchParams().toString()}`;
  const rendered = screenState(userId, householdId);
  const renderedState = useRef(rendered);
  const refreshedFor = useRef<string | undefined>(undefined);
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
      const answered = await askCurrentState();
      asking.current = false;
      if (answered === renderedState.current) {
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
    if (renderedState.current !== rendered) {
      renderedState.current = rendered;
      refreshedFor.current = undefined;
    }
  }, [rendered]);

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
