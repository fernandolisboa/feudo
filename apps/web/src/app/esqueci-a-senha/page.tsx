import type { Metadata } from "next";

import {
  AlreadySignedIn,
  AuthShell,
  ForgotPasswordForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  t,
} from "@/modules/auth";

export const metadata: Metadata = { title: `${t.forgotPassword.title} · Feudo` };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = sanitizeNextPath(next);
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);

  return (
    <AuthShell title={t.forgotPassword.title} subtitle={t.forgotPassword.subtitle}>
      {session ? (
        <>
          <AlreadySignedIn email={session.email} next={nextPath} />
          <div className="border-border mt-6 border-t pt-4">
            <ForgotPasswordForm next={nextPath} hideBackLink />
          </div>
        </>
      ) : (
        <ForgotPasswordForm next={nextPath} />
      )}
    </AuthShell>
  );
}
