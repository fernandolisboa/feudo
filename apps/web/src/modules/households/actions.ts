"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { ROUTES } from "@/lib/routes";
import { getDb } from "@/platform/db/client";
import type { ActionState } from "@/lib/action-state";
import { errorName } from "@/lib/error-name";
import { getCurrentSession, redirectIfTermsOutdated, refuseOtherViewer } from "@/modules/auth";

import {
  acceptInvitation,
  canManageHouseholdSettings,
  cancelInvitation,
  getViewerRole,
  inviteMember,
  leaveHousehold,
  removeMember,
  resendInvitation,
  transferOwnership,
  updateMemberRole,
} from "./membership";
import { setAnalysisStart, setMemberAnalysisStart } from "./analysis-start";
import { requestHouseholdDeletion, restoreHousehold } from "./household-deletion";
import { requireHouseholdSession } from "./require-household-session";
import { createHousehold, switchHousehold } from "./service";
import { householdScope } from "./scope";
import { refuseStaleScreen } from "./stale-screen";
import { t } from "./strings";
import {
  analysisStartFormSchema,
  createHouseholdFormSchema,
  householdIdFormSchema,
  inviteMemberFormSchema,
  invitationIdFormSchema,
  memberAnalysisStartFormSchema,
  memberIdFormSchema,
  switchHouseholdFormSchema,
  updateMemberRoleFormSchema,
} from "./validation";

// Members, invites and the owner-only deletion section are what a membership
// change can alter.
function revalidateHouseholdSettings(): void {
  revalidatePath(ROUTES.settings);
  revalidatePath(ROUTES.privacy);
}

export async function createHouseholdAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = createHouseholdFormSchema.safeParse({
    name: formData.get("name"),
    timeZone: formData.get("timeZone") || undefined,
    reserveMultiple: formData.get("reserveMultiple") || undefined,
  });

  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await getCurrentSession();
  if (session) {
    redirectIfTermsOutdated(session);
  }
  const outcome = await createHousehold(parsed.data, session, getDb(), requestHeaders);

  switch (outcome.status) {
    case "ok":
      redirect(ROUTES.home);
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "already_has_household":
      return { status: "error", message: t.errors.alreadyHasHousehold };
    case "failed":
      return { status: "error", message: t.errors.createFailed };
  }
}

export async function switchHouseholdAction(householdId: string): Promise<ActionState> {
  const parsed = switchHouseholdFormSchema.safeParse({ householdId });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const outcome = await switchHousehold(parsed.data.householdId, requestHeaders);

  switch (outcome.status) {
    case "ok":
      redirect(ROUTES.home);
    case "not_a_member":
      return { status: "error", message: t.errors.notAMember };
    case "failed":
      return { status: "error", message: t.errors.switchFailed };
  }
}

export async function inviteMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = inviteMemberFormSchema.safeParse({
    email: formData.get("email"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await inviteMember(parsed.data, session, getDb(), requestHeaders);

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.inviteSent };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "already_a_member":
      return { status: "error", message: t.errors.alreadyAMember };
    case "already_invited":
      return { status: "error", message: t.errors.alreadyInvited };
    case "rate_limited":
      return { status: "error", message: t.errors.inviteRateLimited };
    case "too_many_pending":
      return { status: "error", message: t.errors.tooManyPendingInvites };
    case "failed":
      return { status: "error", message: t.errors.inviteFailed };
  }
}

export async function cancelInvitationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = invitationIdFormSchema.safeParse({
    invitationId: formData.get("invitationId"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await cancelInvitation(
    parsed.data.invitationId,
    session,
    getDb(),
    requestHeaders,
  );

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.invitationCancelled };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "not_found":
      return { status: "error", message: t.errors.invitationNotFound };
    case "failed":
      return { status: "error", message: t.errors.cancelInvitationFailed };
  }
}

export async function resendInvitationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = invitationIdFormSchema.safeParse({
    invitationId: formData.get("invitationId"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await resendInvitation(
    parsed.data.invitationId,
    session,
    getDb(),
    requestHeaders,
  );

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.inviteSent };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "not_found":
      return { status: "error", message: t.errors.invitationNotFound };
    case "rate_limited":
      return { status: "error", message: t.errors.inviteRateLimited };
    case "failed":
      return { status: "error", message: t.errors.inviteFailed };
  }
}

export async function acceptInvitationAction(invitationId: string): Promise<ActionState> {
  const parsed = invitationIdFormSchema.safeParse({ invitationId });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await getCurrentSession();
  if (session) {
    redirectIfTermsOutdated(session, `/convite/${encodeURIComponent(parsed.data.invitationId)}`);
  }
  const outcome = await acceptInvitation(parsed.data.invitationId, session, requestHeaders);

  switch (outcome.status) {
    case "ok":
      redirect(ROUTES.home);
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_found":
      return { status: "error", message: t.errors.invitationNotFound };
    case "wrong_email":
      return { status: "error", message: t.errors.invitationWrongEmail };
    case "email_not_verified":
      return { status: "error", message: t.errors.emailNotVerified };
    case "failed":
      return { status: "error", message: t.errors.acceptInvitationFailed };
  }
}

export async function removeMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = memberIdFormSchema.safeParse({ memberId: formData.get("memberId") });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await removeMember(parsed.data.memberId, session, requestHeaders);

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.memberRemoved };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "cannot_remove_owner":
      return { status: "error", message: t.errors.cannotRemoveOwner };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "not_found":
      return { status: "error", message: t.errors.memberNotFound };
    case "failed":
      return { status: "error", message: t.errors.removeMemberFailed };
  }
}

export async function updateMemberRoleAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = updateMemberRoleFormSchema.safeParse({
    memberId: formData.get("memberId"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await updateMemberRole(parsed.data, session, requestHeaders);

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.roleUpdated };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "not_found":
      return { status: "error", message: t.errors.memberNotFound };
    case "failed":
      return { status: "error", message: t.errors.updateRoleFailed };
  }
}

export async function leaveHouseholdAction(
  householdId: string,
  viewerId: string,
): Promise<ActionState> {
  const requestHeaders = await headers();
  const session = await requireHouseholdSession();
  const refusal = refuseOtherViewer(viewerId, session) ?? refuseStaleScreen(householdId, session);
  if (refusal) {
    return refusal;
  }
  const outcome = await leaveHousehold(session, getDb(), requestHeaders, new Date());

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      redirect(ROUTES.home);
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "owner_must_transfer_first":
      return { status: "error", message: t.errors.ownerMustTransferFirst };
    case "failed":
      return { status: "error", message: t.errors.leaveFailed };
  }
}

export async function transferOwnershipAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = memberIdFormSchema.safeParse({ memberId: formData.get("memberId") });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const outcome = await transferOwnership(parsed.data.memberId, session, getDb());

  switch (outcome.status) {
    case "ok":
      revalidateHouseholdSettings();
      return { status: "success", message: t.casa.ownershipTransferred };
    case "unauthenticated":
      return { status: "error", message: t.errors.unauthenticated };
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "member_not_found":
      return { status: "error", message: t.errors.memberNotFound };
    case "already_owner":
      return { status: "error", message: t.errors.alreadyOwner };
    case "failed":
      return { status: "error", message: t.errors.transferOwnershipFailed };
  }
}

export async function requestHouseholdDeletionAction(householdId: string): Promise<ActionState> {
  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(householdId, session);
  if (refusal) {
    return refusal;
  }
  const outcome = await requestHouseholdDeletion(session, getDb(), new Date());

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      redirect(ROUTES.home);
    case "not_allowed":
      return { status: "error", message: t.errors.notAllowed };
    case "has_other_members":
    case "failed":
      return { status: "error", message: t.errors.deleteHouseholdFailed };
  }
}

// The restore already counts, whether or not the switch to it works.
async function openRestoredHousehold(householdId: string): Promise<void> {
  try {
    const outcome = await switchHousehold(householdId, await headers());
    if (outcome.status !== "ok") {
      console.warn(`households: opening the restored household failed (${outcome.status})`);
    }
  } catch (error) {
    console.warn(`households: opening the restored household failed (${errorName(error)})`);
  }
}

export async function restoreHouseholdAction(householdId: string): Promise<ActionState> {
  const parsed = householdIdFormSchema.safeParse({ householdId });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }

  const session = await getCurrentSession();
  if (!session) {
    return { status: "error", message: t.errors.unauthenticated };
  }
  redirectIfTermsOutdated(session);
  const outcome = await restoreHousehold(parsed.data.householdId, session, getDb());

  switch (outcome.status) {
    case "ok":
      await openRestoredHousehold(parsed.data.householdId);
      redirect(ROUTES.home);
    case "not_found":
      return { status: "error", message: t.errors.householdNotFound };
    case "failed":
      return { status: "error", message: t.errors.restoreHouseholdFailed };
  }
}

export async function updateAnalysisStartAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = analysisStartFormSchema.safeParse({
    intent: formData.get("intent"),
    analysisStart: formData.get("analysisStart"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidDate };
  }

  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const db = getDb();
  if (!canManageHouseholdSettings(await getViewerRole(session, db))) {
    return { status: "error", message: t.errors.notAllowed };
  }

  const outcome = await setAnalysisStart(
    householdScope(session),
    parsed.data.intent === "set" ? parsed.data.analysisStart : null,
    db,
    new Date(),
  );

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return { status: "success", message: t.casa.analysisStart.saved };
    case "future_date":
      return { status: "error", message: t.errors.invalidDate };
    case "failed":
      return { status: "error", message: t.errors.analysisStartFailed };
  }
}

export async function updateMemberAnalysisStartAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = memberAnalysisStartFormSchema.safeParse({
    memberId: formData.get("memberId"),
    intent: formData.get("intent"),
    analysisStart: formData.get("analysisStart"),
  });
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidDate };
  }

  const session = await requireHouseholdSession();
  const refusal = refuseStaleScreen(formData.get("householdId"), session);
  if (refusal) {
    return refusal;
  }
  const db = getDb();
  if (!canManageHouseholdSettings(await getViewerRole(session, db))) {
    return { status: "error", message: t.errors.notAllowed };
  }

  const outcome = await setMemberAnalysisStart(
    householdScope(session),
    parsed.data.memberId,
    parsed.data.intent === "set" ? parsed.data.analysisStart : null,
    db,
    new Date(),
  );

  switch (outcome.status) {
    case "ok":
      revalidatePath(ROUTES.home, "layout");
      return { status: "success", message: t.casa.analysisStart.saved };
    case "future_date":
      return { status: "error", message: t.errors.invalidDate };
    case "not_member":
      return { status: "error", message: t.errors.memberNotFound };
    case "failed":
      return { status: "error", message: t.errors.analysisStartFailed };
  }
}
