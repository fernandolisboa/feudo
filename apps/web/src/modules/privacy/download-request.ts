import type { FinancialDataKind, recordAccessWithinQuota } from "@/modules/audit";
import {
  DEFAULT_TIME_ZONE,
  getHouseholdSettings,
  householdScope,
  type HouseholdSession,
} from "@/modules/households";

import { getDb } from "@/platform/db/client";

export const DOWNLOAD_RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;

// POST-only already keeps SameSite=Lax cookies from being sent cross-site;
// this refuses any cross-site submit outright as a second line of defense.
// "none" is a user-initiated navigation (typed or bookmarked URL).
export function isCrossSiteRequest(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

export async function defaultHouseholdTimeZone(session: HouseholdSession): Promise<string> {
  const settings = await getHouseholdSettings(householdScope(session), getDb());
  return settings?.timeZone ?? DEFAULT_TIME_ZONE;
}

// The household's own calendar day (CLAUDE.md: dates are displayed in the
// household's time zone), not UTC's — a household west of UTC can still be
// the day before at midnight UTC.
function downloadFilename(prefix: string, at: Date, timeZone: string): string {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
  return `${prefix}-${date}.json`;
}

export type DownloadDeps = {
  now: () => Date;
  householdTimeZone: (session: HouseholdSession) => Promise<string>;
  recordAccessWithinQuota: typeof recordAccessWithinQuota;
};

export type QuotaDownload<T> = {
  request: Request;
  session: HouseholdSession;
  deps: DownloadDeps;
  kind: FinancialDataKind;
  limit: number;
  limitedPath: string;
  filenamePrefix: string;
  read: (at: Date) => Promise<T>;
  toBody: (value: T) => BodyInit;
};

// ADR-0008 (amended 2026-10-03, #25): the limit check, the read and the
// audit write are one atomic step (recordAccessWithinQuota, in the audit
// slice) so a burst of concurrent requests can never all pass; this
// function only decides what to do with the outcome. A failed audit write
// throws inside that step, before any response is constructed, so a
// request that cannot be witnessed never serves a file.
export async function serveQuotaDownload<T>(download: QuotaDownload<T>): Promise<Response> {
  const { request, session, deps } = download;
  const at = deps.now();
  const since = new Date(at.getTime() - DOWNLOAD_RATE_LIMIT_WINDOW_MS);
  const timeZone = await deps.householdTimeZone(session);

  const outcome = await deps.recordAccessWithinQuota(
    session,
    download.kind,
    { limit: download.limit, since },
    () => download.read(at),
  );

  if (outcome.status === "limited") {
    return new Response(null, {
      status: 303,
      headers: { Location: new URL(download.limitedPath, request.url).toString() },
    });
  }

  const filename = downloadFilename(download.filenamePrefix, at, timeZone);
  return new Response(download.toBody(outcome.value), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
