// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Announcements, toastStrings, useAnnouncedAction } from "./toast";

const MESSAGE = "Guardado.";

function Saver({ removeItself = false }: { removeItself?: boolean }) {
  const [shown, setShown] = useState(true);
  const save = useAnnouncedAction(() => {
    if (removeItself) {
      setShown(false);
    }
    return Promise.resolve({ status: "success", message: MESSAGE } as const);
  });
  return shown ? (
    <button type="button" onClick={() => void save()}>
      Salvar
    </button>
  ) : null;
}

function renderPage(props: { removeItself?: boolean } = {}) {
  return render(
    <>
      <Announcements>
        <Saver {...props} />
        <button type="button">Outro</button>
      </Announcements>
      <button type="button">Fora</button>
    </>,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const dismiss = () => button(toastStrings.ptBR.dismiss);
const focus = (element: HTMLElement) => {
  act(() => {
    element.focus();
  });
};
const activate = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
    await Promise.resolve();
  });
};

const rect = (top: number, bottom: number) => new DOMRect(0, top, 300, bottom - top);
let rects: Map<string, DOMRect>;
let scrolled: ReturnType<typeof vi.fn<(element: Element, options: unknown) => void>>;

beforeEach(() => {
  rects = new Map();
  scrolled = vi.fn();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const name =
      this === document.body
        ? "body"
        : this.getAttribute("role") === "group"
          ? "message"
          : this.textContent;
    return rects.get(name) ?? rect(0, 0);
  });
  Element.prototype.scrollIntoView = function (this: Element, options) {
    scrolled(this, options);
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("dismissing a message from the keyboard", () => {
  it.each([
    ["the button", () => activate(dismiss())],
    [
      "Escape",
      () => {
        fireEvent.keyDown(dismiss(), { key: "Escape" });
        return Promise.resolve();
      },
    ],
  ])("returns the focus to where it was before entering the message (%s)", async (_name, close) => {
    renderPage();
    await activate(button("Salvar"));
    focus(button("Outro"));
    focus(dismiss());

    await close();

    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(document.activeElement).toBe(button("Outro"));
  });

  it("returns it to the page when that element is gone, focusable only meanwhile", async () => {
    const { container } = renderPage({ removeItself: true });
    const wrapper = container.firstElementChild as HTMLElement;
    focus(button("Outro"));
    await activate(button("Salvar"));
    focus(dismiss());
    button("Outro").remove();

    await activate(dismiss());

    expect(document.activeElement).toBe(wrapper);
    expect(wrapper.getAttribute("tabindex")).toBe("-1");
    expect(wrapper.className).toContain("outline-none");

    focus(button("Fora"));

    expect(wrapper.hasAttribute("tabindex")).toBe(false);
  });

  it("returns it to the page when the message was entered from nowhere", async () => {
    const { container } = renderPage();
    await activate(button("Salvar"));
    focus(dismiss());

    await activate(dismiss());

    expect(document.activeElement).toBe(container.firstElementChild);
  });

  it("leaves the focus alone when it was never in the message", async () => {
    renderPage();
    await activate(button("Salvar"));
    focus(button("Fora"));

    await activate(dismiss());

    expect(document.activeElement).toBe(button("Fora"));
  });
});

describe("a message over the focused element", () => {
  beforeEach(() => {
    rects.set("message", rect(600, 660));
  });

  it("scrolls the element that already had the focus clear as it appears, without animating", async () => {
    rects.set("Salvar", rect(620, 656));
    renderPage();
    focus(button("Salvar"));

    await activate(button("Salvar"));

    expect(scrolled).toHaveBeenCalledWith(button("Salvar"), {
      block: "nearest",
      behavior: "instant",
    });
  });

  it("scrolls clear whatever gets the focus later", async () => {
    rects.set("Outro", rect(640, 676));
    renderPage();
    await activate(button("Salvar"));

    focus(button("Outro"));

    expect(scrolled.mock.calls.map(([element]) => element)).toEqual([button("Outro")]);
  });

  it("never scrolls the body, which holds the focus when nothing else does", async () => {
    rects.set("body", rect(0, 800));
    renderPage();

    await activate(button("Salvar"));
    fireEvent.focusIn(document.body);

    expect(document.activeElement).toBe(document.body);
    expect(screen.getByText(MESSAGE)).not.toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("never scrolls for what the message does not cover or for the message itself", async () => {
    rects.set("Outro", rect(560, 600));
    rects.set("", rect(610, 650));
    renderPage();
    await activate(button("Salvar"));

    focus(button("Outro"));
    focus(dismiss());

    expect(scrolled).not.toHaveBeenCalled();
  });

  it("stops watching once the message is dismissed", async () => {
    rects.set("Outro", rect(640, 676));
    renderPage();
    await activate(button("Salvar"));
    await activate(dismiss());

    focus(button("Outro"));

    expect(scrolled).not.toHaveBeenCalled();
  });
});
