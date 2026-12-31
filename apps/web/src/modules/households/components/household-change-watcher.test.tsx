// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OFFLINE_COPY_MARKER } from "@/lib/offline-writes";

const navigation = vi.hoisted(() => ({ pathname: "/", query: "", refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.query),
  useRouter: () => ({ refresh: navigation.refresh }),
}));

import { t } from "../strings";
import { HouseholdChangeWatcher } from "./household-change-watcher";

const fetchMock = vi.fn<typeof fetch>();
const INTERVAL_MS = 2_000;

function answer(
  householdId: unknown,
  status = 200,
  userId = "user-a",
  noticeKeys: string[] | null = [],
): void {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify({ householdId, userId, noticeKeys }), { status })),
  );
}

function setVisibility(state: DocumentVisibilityState): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
}

async function becomeVisible(): Promise<void> {
  setVisibility("visible");
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function wait(ms = INTERVAL_MS): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function renderWatcher(householdId = "household-a", noticeKeys: string[] = []) {
  const watcher = (id: string, keys: string[]) => (
    <HouseholdChangeWatcher householdId={id} userId="user-a" noticeKeys={keys} />
  );
  const view = render(watcher(householdId, noticeKeys));
  async function show(
    id: string,
    pathname = navigation.pathname,
    query = navigation.query,
    keys = noticeKeys,
  ) {
    navigation.pathname = pathname;
    navigation.query = query;
    await act(async () => {
      view.rerender(watcher(id, keys));
      await vi.advanceTimersByTimeAsync(0);
    });
  }
  return { unmount: view.unmount, show };
}

const scrollTo = vi.fn();
const changedMessage = () => screen.queryByText(t.casa.changedElsewhere);

beforeEach(() => {
  vi.useFakeTimers();
  navigation.pathname = "/";
  navigation.query = "";
  navigation.refresh.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  answer("household-b");
  scrollTo.mockReset();
  vi.stubGlobal("scrollTo", scrollTo);
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HouseholdChangeWatcher", () => {
  it("asks nothing on the first render or while hidden", async () => {
    renderWatcher();
    setVisibility("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await wait();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes when the page becomes visible and the household changed", async () => {
    renderWatcher();

    await becomeVisible();

    expect(fetchMock).toHaveBeenCalledWith("/api/household", { cache: "no-store" });
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes on in-app navigation", async () => {
    const watcher = renderWatcher();

    await watcher.show("household-a", "/transacoes");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes when only the query changes", async () => {
    const watcher = renderWatcher();

    await watcher.show("household-a", "/", "mes=2026-11");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("asks nothing when re-rendered with the same path and query", async () => {
    navigation.query = "mes=2026-11";
    const watcher = renderWatcher();

    await watcher.show("household-a");
    await watcher.show("household-a", "/", "mes=2026-11");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("makes one postponed check for two quick query changes", async () => {
    answer("household-a");
    const watcher = renderWatcher();
    await becomeVisible();

    await watcher.show("household-a", "/", "mes=2026-11");
    await watcher.show("household-a", "/", "mes=2026-10");
    expect(vi.getTimerCount()).toBe(1);
    await wait();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("refreshes when the person no longer has any household", async () => {
    answer(null);
    renderWatcher();

    await becomeVisible();

    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh for the same household", async () => {
    answer("household-a");
    renderWatcher();

    await becomeVisible();

    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("refreshes when another person signed in to the same household", async () => {
    answer("household-a", 200, "user-b");
    renderWatcher();

    await becomeVisible();

    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes once when the person signed out elsewhere", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 401 })));
    renderWatcher();

    await becomeVisible();
    await wait();
    await becomeVisible();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("asks at most once every 2 seconds", async () => {
    answer("household-a");
    const watcher = renderWatcher();

    await becomeVisible();
    await wait(INTERVAL_MS - 1);
    await watcher.show("household-a", "/transacoes");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await wait(1);
    await becomeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks when the window ends for a change within it, with no further event", async () => {
    answer("household-a");
    const watcher = renderWatcher();
    await becomeVisible();
    answer("household-b");

    await watcher.show("household-a", "/transacoes");
    await watcher.show("household-a", "/contas");
    expect(vi.getTimerCount()).toBe(1);
    await wait(INTERVAL_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(1);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("drops the postponed check if the page is hidden when its time comes", async () => {
    answer("household-a");
    const watcher = renderWatcher();
    await becomeVisible();
    await watcher.show("household-a", "/transacoes");

    setVisibility("hidden");
    await wait();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clears the postponed check on unmount", async () => {
    answer("household-a");
    const watcher = renderWatcher();
    await becomeVisible();
    await watcher.show("household-a", "/transacoes");

    watcher.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("postpones a check made while a request is in flight", async () => {
    let respond: (response: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          respond = resolve;
        }),
    );
    const watcher = renderWatcher();
    await becomeVisible();
    await watcher.show("household-a", "/transacoes");
    await act(async () => {
      respond(new Response(JSON.stringify({ householdId: "household-a", userId: "user-a" })));
      await vi.advanceTimersByTimeAsync(0);
    });

    await wait();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps one request in flight at a time", async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    renderWatcher();

    await becomeVisible();
    await wait();
    await becomeVisible();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the browser is offline", () => vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)],
    [
      "the page is an offline copy",
      () => {
        document.head.innerHTML = `<meta name="${OFFLINE_COPY_MARKER}" content="1">`;
      },
    ],
  ])("asks nothing when %s", async (_, goOffline) => {
    goOffline();
    renderWatcher();

    await becomeVisible();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["the request fails", () => fetchMock.mockRejectedValue(new TypeError("network"))],
    [
      "the answer is not ok",
      () => {
        answer("household-b", 500);
      },
    ],
    [
      "the body has another shape",
      () => {
        answer(7);
      },
    ],
    [
      "the body is not JSON",
      () => fetchMock.mockImplementation(() => Promise.resolve(new Response("<html>"))),
    ],
  ])("does nothing when %s, and asks again later", async (_, fail) => {
    fail();
    renderWatcher();

    await becomeVisible();
    expect(navigation.refresh).not.toHaveBeenCalled();

    answer("household-b");
    await wait();
    await becomeVisible();
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh again for an answer the refresh did not bring", async () => {
    renderWatcher();

    await becomeVisible();
    await wait();
    await becomeVisible();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes again for an answer seen before, once the rendered household was confirmed", async () => {
    renderWatcher();
    await becomeVisible();

    answer("household-a");
    await wait();
    await becomeVisible();
    answer("household-b");
    await wait();
    await becomeVisible();

    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });

  it("compares with the household it was rendered for after a refresh", async () => {
    const watcher = renderWatcher();
    await becomeVisible();
    await watcher.show("household-b");

    await wait();
    await becomeVisible();
    expect(navigation.refresh).toHaveBeenCalledTimes(1);

    answer("household-a");
    await wait();
    await becomeVisible();
    expect(navigation.refresh).toHaveBeenCalledTimes(2);

    await watcher.show("household-a");
    answer("household-b");
    await wait();
    await becomeVisible();
    expect(navigation.refresh).toHaveBeenCalledTimes(3);
  });

  describe("saying that the household on screen changed", () => {
    it("says so once the refreshed screen shows the other household", async () => {
      const watcher = renderWatcher();

      await becomeVisible();
      expect(changedMessage()).toBeNull();

      await watcher.show("household-b");

      expect(changedMessage()).not.toBeNull();
      expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    });

    it("says nothing when the person switched on this screen", async () => {
      answer("household-b");
      const watcher = renderWatcher();

      await watcher.show("household-b", "/transacoes");

      expect(changedMessage()).toBeNull();
    });

    it("can be dismissed", async () => {
      const watcher = renderWatcher();
      await becomeVisible();
      await watcher.show("household-b");

      fireEvent.click(screen.getByRole("button", { name: t.casa.dismissChanged }));

      expect(changedMessage()).toBeNull();
    });

    it("is gone once the person moves on to another household, also back again", async () => {
      const watcher = renderWatcher();
      await becomeVisible();
      await watcher.show("household-b");

      await watcher.show("household-c");
      expect(changedMessage()).toBeNull();
      await watcher.show("household-b");

      expect(changedMessage()).toBeNull();
    });

    it("forgets a change that was undone before the screen showed it", async () => {
      const watcher = renderWatcher();
      await becomeVisible();
      answer("household-a");
      await wait();
      await becomeVisible();

      await watcher.show("household-b");

      expect(changedMessage()).toBeNull();
    });

    it("says nothing when only another person signed in to the same household", async () => {
      answer("household-a", 200, "user-b");
      renderWatcher();

      await becomeVisible();

      expect(changedMessage()).toBeNull();
    });
  });

  describe("pending household deletions", () => {
    it.each([
      ["a household was restored", ["m1:100"], []],
      ["a household was deleted", [], ["m1:100"]],
    ])("refreshes when %s elsewhere", async (_case, rendered, current) => {
      answer("household-a", 200, "user-a", current);
      renderWatcher("household-a", rendered);

      await becomeVisible();

      expect(navigation.refresh).toHaveBeenCalledTimes(1);
      expect(changedMessage()).toBeNull();
    });

    it("does not refresh for the same ones in another order", async () => {
      answer("household-a", 200, "user-a", ["m2:200", "m1:100"]);
      renderWatcher("household-a", ["m1:100", "m2:200"]);

      await becomeVisible();

      expect(navigation.refresh).not.toHaveBeenCalled();
    });

    it("does not refresh when the server could not read them", async () => {
      answer("household-a", 200, "user-a", null);
      renderWatcher("household-a", ["m1:100"]);

      await becomeVisible();

      expect(navigation.refresh).not.toHaveBeenCalled();
    });
  });
});
