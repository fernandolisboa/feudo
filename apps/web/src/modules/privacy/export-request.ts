import { recordAccessWithinQuota } from "@/modules/audit";
import { requireHouseholdSessionForDataRights, type HouseholdSession } from "@/modules/households";

import { ROUTES } from "@/lib/routes";
import {
  defaultHouseholdTimeZone,
  isCrossSiteRequest,
  serveQuotaDownload,
  type DownloadDeps,
} from "./download-request";
import { buildExportDocument, type ExportDocument } from "./export";
import { streamExportDocument } from "./stream-export-document";

export const EXPORT_RATE_LIMIT = 3;

export const EXPORT_RETURN_ROUTES = [ROUTES.privacy, "/aceitar-termos"] as const;
export type ExportReturnRoute = (typeof EXPORT_RETURN_ROUTES)[number];
const DEFAULT_RETURN_ROUTE: ExportReturnRoute = ROUTES.privacy;

function isExportReturnRoute(value: unknown): value is ExportReturnRoute {
  return typeof value === "string" && (EXPORT_RETURN_ROUTES as readonly string[]).includes(value);
}

// The form's own page is the only thing this choice ever opens: an
// allowlist, not the raw field, so a forged value can at most bounce the
// redirect to another known page in this app, never off-site.
async function readReturnRoute(request: Request): Promise<ExportReturnRoute> {
  const contentType = request.headers.get("content-type") ?? "";
  if (
    !contentType.includes("multipart/form-data") &&
    !contentType.includes("application/x-www-form-urlencoded")
  ) {
    return DEFAULT_RETURN_ROUTE;
  }
  try {
    const formData = await request.formData();
    const from = formData.get("from");
    return isExportReturnRoute(from) ? from : DEFAULT_RETURN_ROUTE;
  } catch {
    return DEFAULT_RETURN_ROUTE;
  }
}

export type ExportRequestDeps = DownloadDeps & {
  getSession: () => Promise<HouseholdSession>;
  buildExportDocument: (session: HouseholdSession, exportedAt: Date) => Promise<ExportDocument>;
};

const defaultExportRequestDeps: ExportRequestDeps = {
  getSession: requireHouseholdSessionForDataRights,
  now: () => new Date(),
  householdTimeZone: defaultHouseholdTimeZone,
  recordAccessWithinQuota,
  buildExportDocument,
};

export async function handleExportRequest(
  request: Request,
  overrides: Partial<ExportRequestDeps> = {},
): Promise<Response> {
  if (isCrossSiteRequest(request.headers)) {
    return new Response(null, { status: 403 });
  }

  const deps = { ...defaultExportRequestDeps, ...overrides };
  const returnRoute = await readReturnRoute(request);
  const session = await deps.getSession();

  return serveQuotaDownload({
    request,
    session,
    deps,
    kind: "export",
    limit: EXPORT_RATE_LIMIT,
    limitedPath: `${returnRoute}?exportacao=limite`,
    filenamePrefix: "feudo-meus-dados",
    read: (exportedAt) => deps.buildExportDocument(session, exportedAt),
    toBody: streamExportDocument,
  });
}
