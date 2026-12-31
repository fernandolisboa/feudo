import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/ui/alert";
import {
  AlreadySignedIn,
  AuthShell,
  ClearOfflineCopies,
  SignInForm,
  getCurrentSession,
  isExistingSignUpLink,
  isSavedPasswordProofFor,
  redirectIfAccountDeletionPending,
  resumeAuthorizationPath,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: `${t.signIn.title} · Feudo` };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // A connected app's authorization sends its own query here (ADR-0016).
  const nextPath =
    sanitizeNextPath(typeof params.next === "string" ? params.next : null) ??
    resumeAuthorizationPath(params);

  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  const passwordSaved = params.senha === "redefinida";
  const emailConfirmed = params.confirmado === "1";
  // These arrive from a link or a form meant for whoever holds that sign-up,
  // who may not be the person signed in to this browser.
  if (session && !passwordSaved && !emailConfirmed && !isExistingSignUpLink(params)) {
    redirect(nextPath ?? ROUTES.home);
  }
  const notice = (message: string) => (
    <Alert className="mb-4">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
  if (session) {
    const ownPassword = passwordSaved && isSavedPasswordProofFor(session.userId, params.prova);
    return (
      <AuthShell title={t.signIn.title}>
        {passwordSaved
          ? notice(ownPassword ? t.signIn.passwordSavedOwn : t.signIn.passwordSavedSignedIn)
          : null}
        {emailConfirmed ? notice(t.signIn.emailConfirmedSignedIn) : null}
        <AlreadySignedIn email={session.email} next={nextPath} />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t.signIn.title}>
      <ClearOfflineCopies />
      {passwordSaved ? notice(t.signIn.passwordSaved) : null}
      {emailConfirmed ? notice(t.signIn.emailConfirmed) : null}
      <SignInForm next={nextPath} />
    </AuthShell>
  );
}
