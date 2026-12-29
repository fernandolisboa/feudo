import { describe, expect, it } from "vitest";

import {
  accountReadWindow,
  isWideReadDue,
  narrowedFirstSyncSince,
  transactionsSince,
} from "./transactions-window";

describe("transactionsSince", () => {
  it("starts a first sync at the first day of the month twelve months back", () => {
    expect(transactionsSince(new Date("2026-09-22T10:00:00.000Z"), null)).toBe("2025-09-01");
    expect(transactionsSince(new Date("2026-01-31T23:59:59.000Z"), null)).toBe("2025-01-01");
  });

  it("re-reads a week before the last sync", () => {
    expect(
      transactionsSince(new Date("2026-09-22T10:00:00.000Z"), new Date("2026-09-21T06:00:00.000Z")),
    ).toBe("2026-09-14");
  });

  it("crosses month and year boundaries in UTC", () => {
    expect(
      transactionsSince(new Date("2027-01-03T10:00:00.000Z"), new Date("2027-01-02T03:00:00.000Z")),
    ).toBe("2026-12-26");
  });
});

describe("narrowedFirstSyncSince", () => {
  it("starts at the first day of the previous month, UTC", () => {
    expect(narrowedFirstSyncSince(new Date("2026-09-22T10:00:00.000Z"))).toBe("2026-08-01");
  });

  it("crosses a year boundary in UTC", () => {
    expect(narrowedFirstSyncSince(new Date("2026-01-15T23:59:59.000Z"))).toBe("2025-12-01");
  });
});

describe("accountReadWindow", () => {
  const base = {
    hasHistory: true,
    now: new Date("2026-09-22T06:00:00.000Z"),
    lastSyncedAt: new Date("2026-09-20T06:00:00.000Z"),
    firstSyncSince: null,
    rereadSince: null,
    connectedAt: new Date("2026-01-05T10:00:00.000Z"),
    wideRead: false,
  };
  const weekBefore = new Date("2026-09-13T06:00:00.000Z");

  it("reads an account with no rows from twelve months back, with no created-since read", () => {
    expect(accountReadWindow({ ...base, hasHistory: false })).toEqual({
      kind: "backfill",
      since: "2025-09-01",
      createdSince: null,
    });
  });

  it.each([
    ["2026-08-01", "2026-08-01"],
    ["2024-03-01", "2025-09-01"],
  ])("backfills from the later of a narrowing to %s and twelve months", (narrowed, since) => {
    expect(accountReadWindow({ ...base, hasHistory: false, firstSyncSince: narrowed }).since).toBe(
      since,
    );
  });

  it("reads an account with rows from a week before the last sync, dated and created", () => {
    expect(accountReadWindow(base)).toEqual({
      kind: "incremental",
      since: "2026-09-13",
      createdSince: weekBefore,
    });
  });

  it("never asks for what was created before the connection existed", () => {
    const connectedAt = new Date("2026-09-19T12:00:00.000Z");
    expect(accountReadWindow({ ...base, connectedAt })).toMatchObject({
      since: "2026-09-13",
      createdSince: connectedAt,
    });
  });

  it("reads twelve months and nothing by creation when the connection never synced", () => {
    expect(accountReadWindow({ ...base, lastSyncedAt: null })).toEqual({
      kind: "incremental",
      since: "2025-09-01",
      createdSince: null,
    });
  });

  it("only moves the dated window earlier for a re-read", () => {
    expect(accountReadWindow({ ...base, rereadSince: "2026-03-01" })).toEqual({
      kind: "incremental",
      since: "2026-03-01",
      createdSince: weekBefore,
    });
    expect(accountReadWindow({ ...base, rereadSince: "2026-09-18" }).since).toBe("2026-09-13");
  });

  it("still backfills an account first seen during a re-read", () => {
    expect(
      accountReadWindow({ ...base, hasHistory: false, rereadSince: "2026-03-01" }),
    ).toMatchObject({ kind: "backfill", since: "2025-09-01" });
  });

  it("honours a re-read that reaches further back than a new account's backfill", () => {
    expect(
      accountReadWindow({ ...base, hasHistory: false, wideRead: true, rereadSince: "2024-03-01" }),
    ).toEqual({ kind: "backfill", since: "2024-03-01", createdSince: null });
  });

  it("starts a wide read ninety days before now and keeps the created-since read", () => {
    expect(accountReadWindow({ ...base, wideRead: true })).toEqual({
      kind: "incremental",
      since: "2026-06-24",
      createdSince: weekBefore,
    });
  });

  it.each([
    ["2026-03-01", "2026-03-01"],
    ["2026-09-01", "2026-06-24"],
  ])("takes the earliest of a re-read from %s and a wide read", (rereadSince, since) => {
    expect(accountReadWindow({ ...base, wideRead: true, rereadSince }).since).toBe(since);
  });

  it("keeps a normal window that already reaches further back than a wide read", () => {
    const lastSyncedAt = new Date("2026-05-01T06:00:00.000Z");
    expect(accountReadWindow({ ...base, wideRead: true, lastSyncedAt }).since).toBe("2026-04-24");
  });

  it("never widens an account without history or a connection that never synced", () => {
    expect(accountReadWindow({ ...base, wideRead: true, hasHistory: false }).since).toBe(
      "2025-09-01",
    );
    expect(accountReadWindow({ ...base, wideRead: true, lastSyncedAt: null }).since).toBe(
      "2025-09-01",
    );
  });
});

describe("isWideReadDue", () => {
  const now = new Date("2026-09-22T06:00:00.000Z");
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);

  it("is due for a connection that never tried one", () => {
    expect(isWideReadDue(now, null)).toBe(true);
  });

  it.each([
    [7 * 24, true],
    [7 * 24 - 1, true],
    [6.5 * 24, true],
    [6.5 * 24 - 1, false],
    [24, false],
    [0, false],
  ])("after %s hours is %s", (hours, due) => {
    expect(isWideReadDue(now, hoursAgo(hours))).toBe(due);
  });
});
