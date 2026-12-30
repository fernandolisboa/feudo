import { headers } from "next/headers";

import {
  getCurrentSession,
  readAuthorizationRequest,
  redirectIfAccountDeletionPending,
  redirectIfTermsOutdated,
  resumeAuthorizationPath,
  withNextPath,
  type AuthorizationSearchParams,
} from "@/modules/auth";
import { listHouseholds } from "@/modules/households";

import { arcaScopeLabel } from "./arca-scope-label";

export type ArcaConsentScope = { id: string; label: string };

export type ArcaConsentFormProps = {
  appName: string;
  oauthQuery: string;
  scopes: ArcaConsentScope[];
  householdId: string;
  householdName: string;
  viewerId: string;
  accountName: string;
  accountEmail: string;
  severalHouseholds: boolean;
};

export type ArcaConsentPage =
  | { status: "expired" }
  | { status: "redirect"; to: string }
  | { status: "consent"; form: ArcaConsentFormProps; resumePath: string | undefined };

export async function getArcaConsentPage(
  searchParams: AuthorizationSearchParams,
): Promise<ArcaConsentPage> {
  const request = await readAuthorizationRequest(searchParams);
  if (!request) {
    return { status: "expired" };
  }
  const resume = resumeAuthorizationPath(searchParams);
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  if (!session) {
    return { status: "redirect", to: withNextPath("/entrar", resume) };
  }
  redirectIfTermsOutdated(session, resume);

  const households = await listHouseholds(await headers());
  const current = households.find((household) => household.id === session.householdId);
  if (!current) {
    return { status: "redirect", to: "/comecar" };
  }

  return {
    status: "consent",
    resumePath: resume ?? undefined,
    form: {
      appName: request.app.name,
      oauthQuery: request.oauthQuery,
      scopes: request.scopes.flatMap((scope) => {
        const label = arcaScopeLabel(scope);
        return label === null ? [] : [{ id: scope, label }];
      }),
      householdId: current.id,
      householdName: current.name,
      viewerId: session.userId,
      accountName: session.name,
      accountEmail: session.email,
      severalHouseholds: households.length > 1,
    },
  };
}
