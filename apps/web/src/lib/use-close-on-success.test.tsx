// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "./action-state";
import { useCloseOnSuccess } from "./use-close-on-success";

const SAVED: ActionState = { status: "success", message: "ok" };

afterEach(() => {
  cleanup();
});

describe("useCloseOnSuccess", () => {
  it("closes once per successful answer, not on an error", () => {
    const close = vi.fn();
    function Form({ state }: { state: ActionState }) {
      useCloseOnSuccess(state, close);
      return null;
    }
    const { rerender } = render(<Form state={{ status: "idle" }} />);

    rerender(<Form state={{ status: "error", message: "no" }} />);
    expect(close).not.toHaveBeenCalled();
    rerender(<Form state={SAVED} />);
    rerender(<Form state={SAVED} />);

    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith(false);
  });

  it("closes a parent's dialog from a child form without updating it during render", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let isOpen = true;
    function Form({ state, onOpenChange }: { state: ActionState; onOpenChange: () => void }) {
      useCloseOnSuccess(state, onOpenChange);
      return null;
    }
    function Parent({ state }: { state: ActionState }) {
      const [open, setOpen] = useState(true);
      isOpen = open;
      return (
        <Form
          state={state}
          onOpenChange={() => {
            setOpen(false);
          }}
        />
      );
    }
    const { rerender } = render(<Parent state={{ status: "idle" }} />);

    rerender(<Parent state={SAVED} />);

    expect(isOpen).toBe(false);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("does not close again when a re-render brings a new callback for the same answer", () => {
    const close = vi.fn();
    function Form({ state }: { state: ActionState }) {
      useCloseOnSuccess(state, (open) => {
        close(open);
      });
      return null;
    }
    const { rerender } = render(<Form state={SAVED} />);

    rerender(<Form state={SAVED} />);

    expect(close).toHaveBeenCalledTimes(1);
    rerender(<Form state={{ ...SAVED }} />);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
