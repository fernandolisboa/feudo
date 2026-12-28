import type { ArcaSummary } from "@feudo/core";

import { recordAccessWithinQuota } from "@/modules/audit";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";

import { ROUTES } from "@/lib/routes";
import { buildArcaSummaryDocument } from "./arca-summary";
import {
  defaultHouseholdTimeZone,
  isCrossSiteRequest,
  serveQuotaDownload,
  type DownloadDeps,
} from "./download-request";

export const ARCA_SUMMARY_RATE_LIMIT = 10;

export type ArcaSummaryRequestDeps = DownloadDeps & {
  getSession: () => Promise<HouseholdSession>;
  buildArcaSummaryDocument: (session: HouseholdSession, now: Date) => Promise<ArcaSummary>;
};

const defaultArcaSummaryRequestDeps: ArcaSummaryRequestDeps = {
  getSession: requireHouseholdSession,
  now: () => new Date(),
  householdTimeZone: defaultHouseholdTimeZone,
  recordAccessWithinQuota,
  buildArcaSummaryDocument,
};

export async function handleArcaSummaryRequest(
  request: Request,
  overrides: Partial<ArcaSummaryRequestDeps> = {},
): Promise<Response> {
  if (isCrossSiteRequest(request.headers)) {
    return new Response(null, { status: 403 });
  }

  const deps = { ...defaultArcaSummaryRequestDeps, ...overrides };
  const session = await deps.getSession();

  return serveQuotaDownload({
    request,
    session,
    deps,
    kind: "arca_summary",
    limit: ARCA_SUMMARY_RATE_LIMIT,
    limitedPath: `${ROUTES.privacy}?resumo=limite`,
    filenamePrefix: "feudo-resumo-arca",
    read: (now) => deps.buildArcaSummaryDocument(session, now),
    toBody: (document) => JSON.stringify(document),
  });
}
