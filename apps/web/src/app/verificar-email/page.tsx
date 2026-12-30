import type { Metadata } from "next";
import Link from "next/link";

import { interpolateAll } from "@/lib/interpolate";

import {
  AlreadySignedIn,
  AuthShell,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  ResendVerificationByEmailForm,
  ResendVerificationForm,
  sanitizeNextPath,
  t,
  withNextPath,
} from "@/modules/auth";

export const metadata: Metadata = { title: `${t.verifyEmail.title} · Feudo` };

const linkClassName = "text-brand hover:text-brand-hover underline underline-offset-4";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; link?: string; next?: string }>;
}) {
  const { email, link, next } = await searchParams;
  const nextPath = sanitizeNextPath(next);
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);

  const signedIn = session ? <AlreadySignedIn email={session.email} next={nextPath} /> : null;
  const backToSignIn = (
    <Link href={withNextPath("/entrar", nextPath)} className={linkClassName}>
      {t.verifyEmail.backToSignIn}
    </Link>
  );

  if (link === "expirado") {
    return (
      <AuthShell title={t.verifyEmail.title}>
        {signedIn ? (
          <>
            <p className="mb-4 text-sm">{t.verifyEmail.linkExpiredSignedIn}</p>
            {signedIn}
            <div className="border-border mt-6 border-t pt-4">
              <p className="mb-4 text-sm">{t.verifyEmail.newLinkForAnother}</p>
              <ResendVerificationByEmailForm next={nextPath} />
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">{t.verifyEmail.linkExpired}</p>
            <div className="mt-4">
              <ResendVerificationByEmailForm next={nextPath} />
            </div>
            <div className="mt-4 flex flex-col gap-2 text-sm">
              {backToSignIn}
              <Link href={withNextPath("/registrar", nextPath)} className={linkClassName}>
                {t.verifyEmail.signUpAgain}
              </Link>
            </div>
          </>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.verifyEmail.title}>
      {email ? (
        <>
          <p className="text-sm">{interpolateAll(t.verifyEmail.body, { email })}</p>
          <div className="mt-4">
            <ResendVerificationForm email={email} next={nextPath} />
          </div>
          <div className="mt-4 text-sm">{signedIn ?? backToSignIn}</div>
        </>
      ) : (
        <>
          <p className="text-sm">{t.verifyEmail.bodyMissingEmail}</p>
          <div className="mt-4 text-sm">{signedIn ?? backToSignIn}</div>
        </>
      )}
    </AuthShell>
  );
}
