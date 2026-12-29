export const FIRST_SYNC_MONTHS = 12;
export const RESYNC_OVERLAP_DAYS = 7;
export const WIDE_READ_DAYS = 90;
export const WIDE_READ_EVERY_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
// A daily run drifts by minutes, which must not turn a week into eight days.
const WIDE_READ_SLACK_DAYS = 0.5;

function isoDateOnly(instant: Date): string {
  return instant.toISOString().slice(0, 10);
}

function daysBefore(instant: Date, days: number): Date {
  return new Date(instant.getTime() - days * DAY_MS);
}

function overlapStart(lastSyncedAt: Date): Date {
  return daysBefore(lastSyncedAt, RESYNC_OVERLAP_DAYS);
}

export function isWideReadDue(now: Date, attemptedAt: Date | null): boolean {
  return (
    attemptedAt === null ||
    attemptedAt <= daysBefore(now, WIDE_READ_EVERY_DAYS - WIDE_READ_SLACK_DAYS)
  );
}

// The first sync starts at the first day of the month twelve months back, so
// the ledger holds at least twelve complete months (ADR-0003 averages fixed
// cost over six of them). Later syncs re-read a week before the last one:
// banks post transactions late and revise them, and the unique index on
// (account, provider transaction) turns the overlap into an update.
export function transactionsSince(now: Date, lastSyncedAt: Date | null): string {
  if (lastSyncedAt === null) {
    return isoDateOnly(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - FIRST_SYNC_MONTHS, 1)),
    );
  }
  return isoDateOnly(overlapStart(lastSyncedAt));
}

function later<Value extends Date | string>(a: Value, b: Value): Value {
  return a > b ? a : b;
}

export type ReadWindow = {
  kind: "backfill" | "incremental";
  since: string;
  createdSince: Date | null;
};

export function accountReadWindow(input: {
  hasHistory: boolean;
  now: Date;
  lastSyncedAt: Date | null;
  firstSyncSince: string | null;
  rereadSince: string | null;
  connectedAt: Date;
  wideRead: boolean;
}): ReadWindow {
  const normal = normalReadWindow(input);
  const { rereadSince, wideRead, hasHistory, lastSyncedAt, now } = input;
  // A re-read or a wide read only ever widens the dated read, so it can leave no
  // gap. The wide read is for accounts whose rows it can check.
  const wideSince =
    wideRead && hasHistory && lastSyncedAt !== null
      ? isoDateOnly(daysBefore(now, WIDE_READ_DAYS))
      : null;
  const since = [rereadSince, wideSince].reduce<string>(
    (earliest, widening) => (widening !== null && widening < earliest ? widening : earliest),
    normal.since,
  );
  return { ...normal, since };
}

function normalReadWindow({
  hasHistory,
  now,
  lastSyncedAt,
  firstSyncSince,
  connectedAt,
}: Parameters<typeof accountReadWindow>[0]): ReadWindow {
  const twelveMonths = transactionsSince(now, null);
  if (!hasHistory) {
    // An old narrowing date must not widen a new account's read years later.
    const since = firstSyncSince ? later(firstSyncSince, twelveMonths) : twelveMonths;
    return { kind: "backfill", since, createdSince: null };
  }
  // A posting can be new at the provider yet older than any dated window.
  // Everything there was "created" the day the connection was, so asking from
  // before it would list the whole history again.
  return {
    kind: "incremental",
    since: transactionsSince(now, lastSyncedAt),
    createdSince: lastSyncedAt ? later(overlapStart(lastSyncedAt), connectedAt) : null,
  };
}

// A first sync that kept failing on the twelve-month window (a listing too
// long to page through, or one that never finished before the run's
// deadline) asks for one narrow month instead: enough to make progress and
// clear the error, trading older history for finishing at all (ADR-0005). A
// successful sync clears the error and the incremental window applies from
// then on.
export function narrowedFirstSyncSince(now: Date): string {
  return isoDateOnly(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
}
