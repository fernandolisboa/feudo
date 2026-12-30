export const CONNECTION_SYNC_FAILURES = [
  "no_credentials",
  "credentials_unreadable",
  "invalid_credentials",
  "reauthorization_required",
  "item_not_found",
  "provider_unavailable",
  "listing_too_long",
  "timed_out",
  "too_slow",
  "failed",
] as const;

export type ConnectionSyncFailure = (typeof CONNECTION_SYNC_FAILURES)[number];

// last_sync_error is plain text in the database: a value written by an older
// release, or by hand, still reads as a failure, just without a specific cause.
function isSyncFailure(value: string): value is ConnectionSyncFailure {
  return (CONNECTION_SYNC_FAILURES as readonly string[]).includes(value);
}

export function parseSyncFailure(stored: string | null): ConnectionSyncFailure | null {
  if (stored === null) {
    return null;
  }
  return isSyncFailure(stored) ? stored : "failed";
}

// Failures that mean this connection's own listing is the likely reason, not
// the run's clock or its place in the queue, so a first sync's window
// narrows the moment one of these happens (#84).
export const NARROWING_FAILURES = [
  "listing_too_long",
  "too_slow",
] as const satisfies readonly ConnectionSyncFailure[];

export function isNarrowingFailure(status: ConnectionSyncFailure): boolean {
  return (NARROWING_FAILURES as readonly ConnectionSyncFailure[]).includes(status);
}

// Failures caused by the run's own clock rather than this connection: on
// their own they say nothing about its size. Two in a row — this run and the
// one before it — mean this connection keeps losing its slice to something
// else in the queue, which narrowing is the fallback for.
const DEADLINE_ABORT_FAILURES = [
  "too_slow",
  "timed_out",
] as const satisfies readonly ConnectionSyncFailure[];

function isDeadlineAbort(error: string | null): boolean {
  return error !== null && (DEADLINE_ABORT_FAILURES as readonly string[]).includes(error);
}

// Whether a sync reading the backfill window for at least one account, having
// just ended with `status`, should narrow that window to the previous month. `listing_too_long` and `too_slow`
// always do; a lone `timed_out` does not, since it only says this connection
// landed late in the queue once — but a `timed_out` whose own previous
// attempt (read from the row before this run overwrites it) was itself
// `too_slow` or `timed_out` means two consecutive deadline aborts, and
// narrowing is what lets it make progress at all.
export function shouldNarrowFirstSync(
  status: ConnectionSyncFailure,
  previousError: string | null,
): boolean {
  if (isNarrowingFailure(status)) {
    return true;
  }
  return status === "timed_out" && isDeadlineAbort(previousError);
}

// Three failed attempts in a row, daily or manual, notify the connection's
// owner once: the count only equals this on the attempt that reaches it
// (ADR-0012). Missing credentials never notify: removing them is the
// person's own choice, already explained on the connection.
export const REPEATED_FAILURE_THRESHOLD = 3;

export function reachedRepeatedFailure(
  consecutiveFailures: number,
  failure: ConnectionSyncFailure,
): boolean {
  return failure !== "no_credentials" && consecutiveFailures === REPEATED_FAILURE_THRESHOLD;
}
