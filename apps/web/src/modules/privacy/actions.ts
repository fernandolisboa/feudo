"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb } from "@/platform/db/client";
import type { ActionState } from "@/lib/action-state";
import {
  ACCOUNT_DELETION_PENDING_ROUTE,
  ARCA_DATA_SCOPES,
  decideAuthorization,
  endAppConnectionsForUser,
  getCurrentSession,
  getEmailSender,
  getPendingAccountDeletion,
  readAuthBaseUrl,
  refuseOtherViewer,
  signOutAction,
  t as authT,
  TERMS_ACCEPTANCE_ROUTE,
} from "@/modules/auth";

import { errorName } from "@/lib/error-name";
import { ROUTES } from "@/lib/routes";
import { cancelAccountDeletion, requestAccountDeletion } from "./service";
import { t } from "./strings";

export async function requestAccountDeletionAction(viewerId: string): Promise<ActionState> {
  const session = await getCurrentSession();
  if (!session) {
    return { status: "error", message: t.errors.unauthenticated };
  }
  const refusal = refuseOtherViewer(viewerId, session);
  if (refusal) {
    return refusal;
  }
  const outcome = await requestAccountDeletion(session, getDb(), {
    emailSender: getEmailSender(),
    now: new Date(),
    cancelUrl: `${readAuthBaseUrl()}${ACCOUNT_DELETION_PENDING_ROUTE}`,
  });

  switch (outcome.status) {
    case "ok":
    case "already_pending":
      redirect(ACCOUNT_DELETION_PENDING_ROUTE);
    case "failed":
      return { status: "error", message: t.errors.requestFailed };
  }
}

export async function cancelAccountDeletionAction(): Promise<ActionState> {
  const pending = await getPendingAccountDeletion();
  if (!pending) {
    return { status: "error", message: t.errors.notPending };
  }
  const outcome = await cancelAccountDeletion(pending, getDb());

  switch (outcome.status) {
    case "ok":
      redirect(ROUTES.home);
    case "not_pending":
      return { status: "error", message: t.errors.notPending };
    case "failed":
      return { status: "error", message: t.errors.cancelFailed };
  }
}

export async function signOutFromPendingDeletionAction(): Promise<ActionState> {
  return signOutAction();
}

const appConnectionDecisionSchema = z.object({
  oauthQuery: z.string().min(1).max(4096),
  accept: z.boolean(),
  scopes: z.array(z.string().max(64)).max(8),
  householdId: z.string().min(1).max(128),
  viewerId: z.string().min(1).max(128),
});

export async function decideAppConnectionAction(input: unknown): Promise<ActionState> {
  const copy = t.arcaConsent;
  const parsed = appConnectionDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: copy.failed };
  }
  const { accept, scopes, oauthQuery, householdId, viewerId } = parsed.data;
  if (accept && !ARCA_DATA_SCOPES.some((scope) => scopes.includes(scope))) {
    return { status: "error", message: copy.noData };
  }

  const outcome = await decideAuthorization(
    { oauthQuery, householdId, viewerId, accept, scopes },
    await headers(),
  );

  switch (outcome.status) {
    case "redirect":
      redirect(outcome.url);
    case "viewer_changed":
      revalidatePath(ROUTES.authorizeApp);
      return { status: "error", message: authT.errors.otherViewer };
    case "household_changed":
      revalidatePath(ROUTES.authorizeApp);
      return { status: "error", message: copy.householdChanged };
    case "expired":
      return { status: "error", message: copy.expired };
    case "rate_limited":
      return { status: "error", message: copy.rateLimited };
    case "failed":
      return { status: "error", message: copy.failed };
  }
}

export async function disconnectAppAction(): Promise<ActionState> {
  const session = await getCurrentSession();
  if (!session) {
    return { status: "error", message: t.errors.unauthenticated };
  }
  try {
    await endAppConnectionsForUser(getDb(), session.userId);
  } catch (error) {
    console.error("app disconnect failed", errorName(error));
    return { status: "error", message: t.arcaConnection.failed };
  }
  revalidatePath(ROUTES.privacy);
  revalidatePath(TERMS_ACCEPTANCE_ROUTE);
  return { status: "success", message: t.arcaConnection.disconnected };
}
