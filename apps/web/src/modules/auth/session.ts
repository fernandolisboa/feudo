import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { getDb } from "@/platform/db/client";
import { resolveHouseholdId } from "./active-household";
import { getAuth } from "./auth";
import { sanitizeNextPath, withNextPath } from "./next-redirect";
import { hasAcceptedCurrentTerms, TERMS_ACCEPTANCE_ROUTE } from "./terms";

export type CurrentSession = {
  userId: string;
  name: string;
  email: string;
  householdId: string | null;
  theme: string;
  layout: string;
  termsVersion: string;
};

// The theme and layout columns' DB defaults guarantee a value once a user
// exists; deciding which strings are valid is modules/theme's job
// (resolveTheme, resolveShellLayout), not auth's — auth must not import
// theme at runtime.
const RAW_THEME_FALLBACK = "caderno";
const RAW_LAYOUT_FALLBACK = "sidebar";

// Wrapped in React's cache() so the root layout, the signed-in route group's
// layout and a page can each call this once per request without three round
// trips to the session store; outside a React render (e.g. these modules'
// own tests) cache() is a no-op and every call runs fresh.
export const getCurrentSession = cache(async (): Promise<CurrentSession | null> => {
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  // A user whose account deletion is pending is signed in only to cancel it
  // (getPendingAccountDeletion below); everywhere else they are signed out.
  if (!session || session.user.deletionRequestedAt) {
    return null;
  }

  const householdId = await resolveHouseholdId(
    getDb(),
    session.user.id,
    session.session.id,
    session.session.activeOrganizationId ?? null,
  );

  return {
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    householdId,
    theme: session.user.theme ?? RAW_THEME_FALLBACK,
    layout: session.user.layout ?? RAW_LAYOUT_FALLBACK,
    termsVersion: session.user.termsVersion,
  };
});

export const ACCOUNT_DELETION_PENDING_ROUTE = "/exclusao-agendada";

export type PendingAccountDeletion = {
  userId: string;
  name: string;
  email: string;
  deletionRequestedAt: Date;
};

// The one session read that sees a user whose account deletion is pending:
// only the cancel page and its action use it.
export const getPendingAccountDeletion = cache(async (): Promise<PendingAccountDeletion | null> => {
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  const deletionRequestedAt = session?.user.deletionRequestedAt;
  if (!session || !deletionRequestedAt) {
    return null;
  }
  return {
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    deletionRequestedAt: new Date(deletionRequestedAt),
  };
});

// Every page that reads the session passes it here: a user whose account
// deletion is pending has no session anywhere else, and the cancel page is
// the one place they may go (ADR-0001, 2026-10-03).
export async function redirectIfAccountDeletionPending(
  session: CurrentSession | null,
): Promise<void> {
  if (!session && (await getPendingAccountDeletion())) {
    redirect(ACCOUNT_DELETION_PENDING_ROUTE);
  }
}

// Every signed-in page passes here after the pending-deletion check: a user
// who accepted an older version of the terms and privacy policy accepts the
// current one before using Feudo again (ADR-0008, #25). Deleting the account
// and exporting data stay reachable from the acceptance page itself.
export function redirectIfTermsOutdated(session: CurrentSession, next?: string | null): void {
  if (!hasAcceptedCurrentTerms(session)) {
    redirect(withNextPath(TERMS_ACCEPTANCE_ROUTE, sanitizeNextPath(next)));
  }
}
