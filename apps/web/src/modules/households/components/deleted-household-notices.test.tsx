// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

import { DeletedHouseholdNotices } from "./deleted-household-notices";

const notice = { key: "membership-1:1000", householdName: "Casa da praia" };
const other = { key: "membership-2:1000", householdName: "Casa do campo" };

function view(notices = [notice]) {
  return (
    <main>
      <DeletedHouseholdNotices notices={notices} currentName="Casa nova" />
    </main>
  );
}

const dismissButtons = () => screen.queryAllByRole("button", { name: "Dispensar aviso" });

beforeEach(() => {
  pathname.value = "/";
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DeletedHouseholdNotices", () => {
  it("says which household was deleted and where the person is now, linking to the details", () => {
    render(view());

    expect(screen.getByRole("status").textContent).toContain(
      "A casa Casa da praia foi excluída. Você está na casa Casa nova.",
    );
    expect(screen.getByRole("link", { name: "Ver detalhes" }).getAttribute("href")).toBe(
      "/configuracoes/privacidade",
    );
  });

  it("stays out of Privacidade, which has the detailed notice", () => {
    pathname.value = "/configuracoes/privacidade";
    render(view());

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders nothing on the server, so a dismissed notice never flashes", () => {
    expect(renderToString(view())).toBe("<main></main>");
  });

  it("remembers a dismissal across loads", () => {
    const first = render(view());
    fireEvent.click(dismissButtons()[0] as HTMLElement);

    expect(screen.queryByRole("status")).toBeNull();
    expect(window.localStorage.getItem(`feudo:household-deletion-dismissed:${notice.key}`)).toBe(
      "1",
    );

    first.unmount();
    render(view());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("still shows a notice whose key is another person's or a later deletion's", () => {
    window.localStorage.setItem(`feudo:household-deletion-dismissed:${notice.key}`, "1");
    render(view([{ ...notice, key: "membership-1:2000" }]));

    expect(screen.getByRole("status")).not.toBeNull();
  });

  it("still hides for this page view when the browser refuses storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    render(view());

    fireEvent.click(dismissButtons()[0] as HTMLElement);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("moves focus to the next notice's dismiss button, then to the page", () => {
    render(view([notice, other]));
    const [first, second] = dismissButtons() as [HTMLElement, HTMLElement];
    first.focus();

    fireEvent.click(first);
    expect(document.activeElement).toBe(second);

    fireEvent.click(second);
    const main = screen.getByRole("main");
    expect(main.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(main);
  });
});
