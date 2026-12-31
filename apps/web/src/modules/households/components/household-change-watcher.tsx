"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { isBrowserOffline } from "@/lib/offline-writes";
import { Notice } from "@/ui/notice";

import { CURRENT_HOUSEHOLD_PATH, currentHouseholdAnswerSchema } from "../current-household-answer";
import { t } from "../strings";
import { DismissNoticeButton } from "./dismiss-notice-button";

const MIN_INTERVAL_MS = 2_000;

const SIGNED_OUT = "signed-out";

type ScreenState = { key: string; householdId: string | null };

function screenState(
  userId: string,
  householdId: string | null,
  noticeKeys: readonly string[],
): ScreenState {
  return { key: JSON.stringify([userId, householdId, [...noticeKeys].sort()]), householdId };
}

// A failure answers nothing: this check only ever saves the person a reload.
async function askCurrentState(
  shownNoticeKeys: readonly string[],
): Promise<ScreenState | undefined> {
  try {
    const response = await fetch(CURRENT_HOUSEHOLD_PATH, { cache: "no-store" });
    if (response.status === 401) {
      return { key: SIGNED_OUT, householdId: null };
    }
    if (!response.ok) {
      return undefined;
    }
    const answer = currentHouseholdAnswerSchema.safeParse(await response.json()).data;
    return answer
      ? screenState(answer.userId, answer.householdId, answer.noticeKeys ?? shownNoticeKeys)
      : undefined;
  } catch {
    return undefined;
  }
}

// The shared layout is not rendered again on in-app navigation, so a household
// switched, deleted or left elsewhere would keep its name over another's data,
// and so would another person signing in on this browser. A deletion notice
// would likewise outlive the restore.
export function HouseholdChangeWatcher({
  householdId,
  userId,
  noticeKeys,
}: {
  householdId: string;
  userId: string;
  noticeKeys: readonly string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const route = `${pathname}?${useSearchParams().toString()}`;
  const rendered = screenState(userId, householdId, noticeKeys).key;
  const shown = useRef({ key: rendered, householdId, noticeKeys });
  const refreshedFor = useRef<string | undefined>(undefined);
  const lastAskedAt = useRef(-Infinity);
  const asking = useRef(false);
  const lastRoute = useRef(route);
  const postponed = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The household this component asked the screen to follow: a switch made on
  // this screen never sets it, so only a change from elsewhere is announced.
  const [followed, setFollowed] = useState<string | null>(null);
  const [lastHouseholdId, setLastHouseholdId] = useState(householdId);
  if (lastHouseholdId !== householdId) {
    setLastHouseholdId(householdId);
    if (followed !== householdId) {
      setFollowed(null);
    }
  }
  const changedElsewhere = followed === householdId;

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
      const answered = await askCurrentState(shown.current.noticeKeys);
      asking.current = false;
      if (answered?.key === shown.current.key) {
        refreshedFor.current = undefined;
        // What was to be followed never came: the screen is already current.
        setFollowed((id) => (id === shown.current.householdId ? id : null));
        return;
      }
      if (answered === undefined || answered.key === refreshedFor.current) {
        return;
      }
      refreshedFor.current = answered.key;
      if (answered.householdId && answered.householdId !== shown.current.householdId) {
        setFollowed(answered.householdId);
      }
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
    if (shown.current.key !== rendered) {
      shown.current = { key: rendered, householdId, noticeKeys };
      refreshedFor.current = undefined;
    }
  }, [rendered, householdId, noticeKeys]);

  // The page under the message was rebuilt, wherever the person had scrolled to;
  // the top also shows which household it is now.
  useEffect(() => {
    if (changedElsewhere) {
      window.scrollTo({ top: 0 });
    }
  }, [changedElsewhere]);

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

  // Always mounted, so that screen readers hear the message when it arrives.
  return (
    <div aria-live="polite">
      {changedElsewhere ? (
        <Notice
          action={
            <div className="-mt-2 -mb-1 flex justify-end sm:my-0">
              <DismissNoticeButton
                label={t.casa.dismissChanged}
                onDismiss={() => {
                  setFollowed(null);
                }}
              />
            </div>
          }
        >
          {t.casa.changedElsewhere}
        </Notice>
      ) : null}
    </div>
  );
}
