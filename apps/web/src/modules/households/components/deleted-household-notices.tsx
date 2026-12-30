"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";

import { interpolateAll } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/ui/button";
import { Notice } from "@/ui/notice";

import { t } from "../strings";

export type DeletedHouseholdNotice = { key: string; householdName: string };

const DISMISSED_PREFIX = "feudo:household-deletion-dismissed:";
const DISMISS_ATTRIBUTE = "data-household-notice-dismiss";
const FORGET_AFTER_PURGE_MS = 2 * 24 * 60 * 60 * 1000;

function isStoredAsDismissed(key: string): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_PREFIX + key) !== null;
  } catch {
    return false;
  }
}

// A key ends with its purge time. The purge job runs once a day, so the notice
// can outlive that time by up to a day; two days leaves room for a late run.
function forgetPurgedDismissals(): void {
  const purged = Object.keys(window.localStorage).filter(
    (name) =>
      name.startsWith(DISMISSED_PREFIX) &&
      Number(name.slice(name.lastIndexOf(":") + 1)) < Date.now() - FORGET_AFTER_PURGE_MS,
  );
  for (const name of purged) {
    window.localStorage.removeItem(name);
  }
}

function storeDismissal(key: string): void {
  try {
    forgetPurgedDismissals();
    window.localStorage.setItem(DISMISSED_PREFIX + key, "1");
  } catch {
    // Storage refused: the component's own state still hides it for this page view.
  }
}

function subscribeToNothing(): () => void {
  return () => undefined;
}

function moveFocusFrom(button: HTMLElement): void {
  const buttons = [...document.querySelectorAll<HTMLElement>(`[${DISMISS_ATTRIBUTE}]`)];
  const index = buttons.indexOf(button);
  const next = buttons[index + 1] ?? buttons[index - 1];
  if (next) {
    next.focus();
    return;
  }
  const main = button.closest("main");
  if (main) {
    main.tabIndex = -1;
    main.style.outline = "none";
    main.addEventListener(
      "blur",
      () => {
        main.removeAttribute("tabindex");
        main.style.removeProperty("outline");
      },
      { once: true },
    );
    main.focus({ preventScroll: true });
  }
}

export function DeletedHouseholdNotices({
  notices,
  currentName,
}: {
  notices: DeletedHouseholdNotice[];
  currentName: string;
}) {
  const pathname = usePathname();
  const [hidden, setHidden] = useState<readonly string[]>([]);

  if (pathname === ROUTES.privacy) {
    return null;
  }

  return notices
    .filter((notice) => !hidden.includes(notice.key))
    .map((notice) => (
      <DeletedHousehold
        key={notice.key}
        notice={notice}
        currentName={currentName}
        onDismiss={() => {
          storeDismissal(notice.key);
          setHidden((keys) => [...keys, notice.key]);
        }}
      />
    ));
}

function DeletedHousehold({
  notice,
  currentName,
  onDismiss,
}: {
  notice: DeletedHouseholdNotice;
  currentName: string;
  onDismiss: () => void;
}) {
  // The server snapshot counts as dismissed, so a dismissed notice never flashes.
  const dismissed = useSyncExternalStore(
    subscribeToNothing,
    () => isStoredAsDismissed(notice.key),
    () => true,
  );
  if (dismissed) {
    return null;
  }

  const copy = t.casa.deletedNotice;
  return (
    <Notice
      action={
        <div className="flex w-full items-center justify-between gap-1 sm:w-auto">
          <Link
            href={ROUTES.privacy}
            className={cn(buttonVariants({ variant: "link", size: "sm" }), "px-0")}
          >
            {copy.details}
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={interpolateAll(copy.dismiss, { name: notice.householdName })}
            {...{ [DISMISS_ATTRIBUTE]: "" }}
            onClick={(event) => {
              moveFocusFrom(event.currentTarget);
              onDismiss();
            }}
          >
            <X aria-hidden />
          </Button>
        </div>
      }
    >
      {interpolateAll(copy.message, { name: notice.householdName, current: currentName })}
    </Notice>
  );
}
