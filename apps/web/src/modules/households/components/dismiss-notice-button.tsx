"use client";

import { X } from "lucide-react";

import { Button } from "@/ui/button";

const DISMISS_ATTRIBUTE = "data-household-notice-dismiss";

// The button goes away with its notice: focus moves to a sibling notice, or to
// the page, instead of falling on the body.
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

export function DismissNoticeButton({
  label,
  onDismiss,
}: {
  label: string;
  onDismiss: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      {...{ [DISMISS_ATTRIBUTE]: "" }}
      onClick={(event) => {
        moveFocusFrom(event.currentTarget);
        onDismiss();
      }}
    >
      <X aria-hidden />
    </Button>
  );
}
