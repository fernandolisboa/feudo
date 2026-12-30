import { localDateOf, shiftIsoDate } from "@feudo/core";

import { formatIsoDate } from "@/lib/format-date";
import { interpolate } from "@/lib/interpolate";

import { t } from "./strings";

// Also written in SQL: bank_account_give_back_held_out (migration 0048).
export const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

export type Freshness = {
  day: "today" | "yesterday" | "earlier";
  date: string;
  time: string;
};

function formatTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(instant);
}

// "Today" and "yesterday" are the household's own calendar days, not UTC's:
// a 23:30 read in São Paulo is still today there while UTC has moved on.
export function describeFreshness(syncedAt: Date, now: Date, timeZone: string): Freshness {
  const syncedDay = localDateOf(syncedAt, timeZone);
  const today = localDateOf(now, timeZone);
  const day =
    syncedDay === today ? "today" : syncedDay === shiftIsoDate(today, -1) ? "yesterday" : "earlier";
  return {
    day,
    date: formatIsoDate(syncedDay),
    time: formatTime(syncedAt, timeZone),
  };
}

export function displayedAsOf(account: { syncedAt: Date; providerUpdatedAt: Date | null }): Date {
  return account.providerUpdatedAt ?? account.syncedAt;
}

// What an account's data is as of: when the provider last read the bank, else
// the connection's last successful read, not the account's own stamp, which an
// account the provider stops listing keeps forever.
export function accountAsOf(account: {
  syncedAt: Date;
  connectionSyncedAt: Date | null;
  providerUpdatedAt: Date | null;
}): Date {
  return account.providerUpdatedAt ?? account.connectionSyncedAt ?? account.syncedAt;
}

export function staleBefore(now: Date): Date {
  return new Date(now.getTime() - STALE_AFTER_MS);
}

// A closed account has nothing to refresh.
export function isStale(
  account: {
    syncedAt: Date;
    closedAt: Date | null;
    connectionSyncedAt: Date | null;
    providerUpdatedAt: Date | null;
  },
  now: Date,
): boolean {
  if (account.closedAt !== null) {
    return false;
  }
  return accountAsOf(account) < staleBefore(now);
}

export function closedLabel(closedAt: Date, timeZone: string): string {
  return interpolate(t.accounts.closed, "{date}", formatIsoDate(localDateOf(closedAt, timeZone)));
}

export function freshnessLabel(freshness: Freshness): string {
  switch (freshness.day) {
    case "today":
      return interpolate(t.freshness.today, "{time}", freshness.time);
    case "yesterday":
      return interpolate(t.freshness.yesterday, "{time}", freshness.time);
    case "earlier":
      return `${freshness.date}, ${freshness.time}`;
  }
}
