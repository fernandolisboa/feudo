import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/ui/alert";
import {
  AlreadySignedIn,
  AuthShell,
  MagicLinkForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: `${t.magicLink.title} · Feudo` };

export default async function MagicLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ cadastro?: string; error?: string; next?: string }>;
}) {
  const { cadastro, error, next } = await searchParams;
  const nextPath = sanitizeNextPath(next);

  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  if (session && cadastro !== "existente") {
    redirect(nextPath ?? ROUTES.home);
  }

  const form = (
    <>
      {error ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{t.magicLink.invalidOrExpired}</AlertDescription>
        </Alert>
      ) : null}
      <MagicLinkForm next={nextPath} hideBackLink={session !== null} />
    </>
  );

  return (
    <AuthShell title={t.magicLink.title} subtitle={t.magicLink.subtitle}>
      {session ? (
        <>
          <AlreadySignedIn email={session.email} next={nextPath} />
          <div className="border-border mt-6 border-t pt-4">{form}</div>
        </>
      ) : (
        form
      )}
    </AuthShell>
  );
}
