"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getDb } from "@/platform/db/client";
import type { ActionState } from "@/lib/action-state";
import { ROUTES } from "@/lib/routes";
import { sanitizeNextPath, sanitizeNextPathFromFormData, withNextPath } from "./next-redirect";
import { refuseOtherViewer } from "./other-viewer";
import { savedPasswordProof } from "./saved-password-proof";
import { getCurrentSession } from "./session";
import { t } from "./strings";
import { confirmedSignInPath, expiredConfirmationPath } from "./verification-link-url";
import { recordCurrentTermsAcceptance, TERMS_NOT_ACCEPTED } from "./terms";
import {
  confirmEmail,
  requestMagicLink,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from "./service";
import {
  confirmEmailFormSchema,
  magicLinkFormSchema,
  requestPasswordResetFormSchema,
  resendVerificationFormSchema,
  resetPasswordFormSchema,
  signInFormSchema,
  signUpFormSchema,
} from "./validation";

export async function signUpAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = signUpFormSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    termsAccepted: formData.get("termsAccepted") !== null,
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await signUp(parsed.data, requestHeaders, nextPath);

  switch (outcome.status) {
    case "ok": {
      const verifyEmailQuery = new URLSearchParams({ email: parsed.data.email });
      if (nextPath) {
        verifyEmailQuery.set("next", nextPath);
      }
      redirect(`/verificar-email?${verifyEmailQuery.toString()}`);
    }
    case "terms_not_accepted":
      return { status: "error", message: errors.termsRequired };
    case "registration_closed":
      return { status: "error", message: errors.registrationClosed };
    case "invite_required":
      return { status: "error", message: errors.inviteRequired };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "sign_up_failed":
      return { status: "error", message: errors.signUpFailed };
  }
}

export type SignInState =
  ActionState | { status: "error"; message: string; unconfirmedEmail: string };

export async function signInAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<SignInState> {
  const errors = t.errors;

  const parsed = signInFormSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await signIn(parsed.data, requestHeaders);

  switch (outcome.status) {
    case "ok":
      redirect(nextPath ?? ROUTES.home);
    case "invalid_credentials":
      return { status: "error", message: errors.invalidCredentials };
    case "email_not_verified":
      return {
        status: "error",
        message: errors.emailNotVerified,
        unconfirmedEmail: parsed.data.email,
      };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.invalidCredentials };
  }
}

export async function confirmEmailAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = confirmEmailFormSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await confirmEmail(parsed.data, requestHeaders);

  switch (outcome.status) {
    case "signed_in":
      redirect(nextPath ?? ROUTES.home);
    case "confirmed_without_session":
      redirect(confirmedSignInPath(nextPath));
    case "invalid_token":
      redirect(expiredConfirmationPath(nextPath));
    case "invalid_credentials":
      return { status: "error", message: t.confirmEmail.notThisPassword };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.confirmFailed };
  }
}

export async function resendVerificationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = resendVerificationFormSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await resendVerification(parsed.data.email, requestHeaders, nextPath);

  switch (outcome.status) {
    case "ok":
      return { status: "success", message: t.verifyEmail.resent };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.resendFailed };
  }
}

export async function signOutAction(next?: string): Promise<ActionState> {
  const requestHeaders = await headers();
  const outcome = await signOut(requestHeaders);
  if (outcome.status === "failed") {
    return { status: "error", message: t.errors.signOutFailed };
  }
  redirect(withNextPath("/entrar", sanitizeNextPath(next)));
}

export async function requestMagicLinkAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = magicLinkFormSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await requestMagicLink(parsed.data.email, requestHeaders, nextPath);

  switch (outcome.status) {
    case "ok":
      return { status: "success", message: t.magicLink.sent };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.magicLinkFailed };
  }
}

export async function requestPasswordResetAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = requestPasswordResetFormSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const nextPath = sanitizeNextPathFromFormData(formData);
  const requestHeaders = await headers();
  const outcome = await requestPasswordReset(parsed.data.email, requestHeaders, nextPath);

  switch (outcome.status) {
    case "ok":
      return { status: "success", message: t.forgotPassword.sent };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.resetRequestFailed };
  }
}

export async function resetPasswordAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const errors = t.errors;

  const parsed = resetPasswordFormSchema.safeParse({
    token: formData.get("token"),
    newPassword: formData.get("newPassword"),
  });

  if (!parsed.success) {
    return { status: "error", message: errors.invalidInput };
  }

  const requestHeaders = await headers();
  const outcome = await resetPassword(parsed.data, requestHeaders);

  switch (outcome.status) {
    case "ok": {
      const proof = outcome.userId ? savedPasswordProof(outcome.userId) : null;
      const signInPath = proof
        ? `/entrar?senha=redefinida&prova=${proof}`
        : "/entrar?senha=redefinida";
      redirect(withNextPath(signInPath, sanitizeNextPathFromFormData(formData)));
    }
    case "invalid_token":
      return { status: "error", message: t.resetPassword.invalidOrExpired };
    case "rate_limited":
      return { status: "error", message: errors.rateLimited };
    case "failed":
      return { status: "error", message: errors.resetFailed };
  }
}

export async function acceptTermsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const nextPath = sanitizeNextPathFromFormData(formData);
  const session = await getCurrentSession();
  if (!session) {
    redirect(withNextPath("/entrar", nextPath));
  }
  const refusal = refuseOtherViewer(formData.get("viewerId"), session);
  if (refusal) {
    return refusal;
  }
  if (formData.get("termsAccepted") === null) {
    return { status: "error", message: t.errors.termsRequired };
  }
  let name: string | undefined;
  if (session.termsVersion === TERMS_NOT_ACCEPTED) {
    const parsed = signUpFormSchema.shape.name.safeParse(formData.get("name"));
    if (!parsed.success) {
      return { status: "error", message: t.errors.invalidInput };
    }
    name = parsed.data;
  }
  try {
    await recordCurrentTermsAcceptance(getDb(), session, new Date(), name);
  } catch {
    return { status: "error", message: t.acceptTerms.failed };
  }
  redirect(nextPath ?? ROUTES.home);
}
