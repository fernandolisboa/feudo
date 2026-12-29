import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/ui/alert";
import {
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
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const nextPath = sanitizeNextPath(next);

  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  if (session) {
    redirect(nextPath ?? ROUTES.home);
  }

  return (
    <AuthShell title={t.magicLink.title} subtitle={t.magicLink.subtitle}>
      {error ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{t.magicLink.invalidOrExpired}</AlertDescription>
        </Alert>
      ) : null}
      <MagicLinkForm next={nextPath} />
    </AuthShell>
  );
}
