import { restrictArcaSummary, type ArcaSummary } from "@feudo/core";

import { recordAccessWithinQuota } from "@/modules/audit";
import {
  ARCA_DATA_SCOPES,
  ARCA_NAMES_SCOPE,
  hasAcceptedCurrentTerms,
  resolveAppAccess,
  type AppAccess,
  type ConnectedAppScope,
} from "@/modules/auth";
import type { HouseholdSession } from "@/modules/households";

import { errorName } from "@/lib/error-name";
import { getDb } from "@/platform/db/client";
import { buildArcaSummaryDocument } from "./arca-summary";

export const ARCA_CONNECTION_READ_LIMIT = 24;
const ARCA_CONNECTION_WINDOW_MS = 24 * 60 * 60 * 1000;
const ACCEPTABLE_SCOPES: readonly ConnectedAppScope[] = [...ARCA_DATA_SCOPES, ARCA_NAMES_SCOPE];

export type ArcaConnectionRequestDeps = {
  now: () => Date;
  resolveAppAccess: (token: string, now: Date) => Promise<AppAccess | null>;
  recordAccessWithinQuota: typeof recordAccessWithinQuota;
  buildArcaSummaryDocument: (session: HouseholdSession, now: Date) => Promise<ArcaSummary>;
};

const defaultDeps: ArcaConnectionRequestDeps = {
  now: () => new Date(),
  resolveAppAccess: (token, now) => resolveAppAccess(getDb(), token, now),
  recordAccessWithinQuota,
  buildArcaSummaryDocument,
};

function answer(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...headers, "Cache-Control": "no-store" } });
}

function unauthorized(): Response {
  return answer(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
}

function bearerToken(headers: Headers): string | null {
  return /^Bearer +(\S+)$/i.exec(headers.get("authorization") ?? "")?.[1] ?? null;
}

async function readWithToken(token: string, deps: ArcaConnectionRequestDeps): Promise<Response> {
  const now = deps.now();
  const access = await deps.resolveAppAccess(token, now);
  if (!access) {
    return unauthorized();
  }
  if (!hasAcceptedCurrentTerms(access.session)) {
    return answer(403, { error: "terms_required" });
  }

  const outcome = await deps.recordAccessWithinQuota(
    access.session,
    "arca_connection",
    { limit: ARCA_CONNECTION_READ_LIMIT, now, windowMs: ARCA_CONNECTION_WINDOW_MS },
    () => deps.buildArcaSummaryDocument(access.session, now),
  );
  if (outcome.status === "limited") {
    const seconds = Math.ceil((outcome.retryAt.getTime() - now.getTime()) / 1000);
    return answer(429, { error: "rate_limited" }, { "Retry-After": String(Math.max(1, seconds)) });
  }

  const granted = (scope: ConnectedAppScope) => access.scopes.includes(scope);
  const [balances, investments, income] = ARCA_DATA_SCOPES;
  return answer(200, {
    accepted: ACCEPTABLE_SCOPES.filter(granted),
    summary: restrictArcaSummary(outcome.value, {
      cash: granted(balances),
      investments: granted(investments),
      incomes: granted(income),
      names: granted(ARCA_NAMES_SCOPE),
    }),
  });
}

export async function handleArcaConnectionRequest(
  request: Request,
  overrides: Partial<ArcaConnectionRequestDeps> = {},
): Promise<Response> {
  const token = bearerToken(request.headers);
  if (token === null) {
    return unauthorized();
  }
  try {
    return await readWithToken(token, { ...defaultDeps, ...overrides });
  } catch (error) {
    console.error("arca connection read failed", errorName(error));
    return answer(500, { error: "unavailable" });
  }
}
