import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  AuthShell,
  CreatePasswordForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  sessionHasPasswordSignIn,
  t,
  withNextPath,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: `${t.passwordRemoved.title} · Feudo` };

export default async function PasswordRemovedPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = sanitizeNextPath(next);
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  if (!session) {
    redirect(withNextPath("/entrar", nextPath));
  }
  if (await sessionHasPasswordSignIn(session)) {
    redirect(nextPath ?? ROUTES.home);
  }

  return (
    <AuthShell title={t.passwordRemoved.title}>
      <p className="text-sm">{t.passwordRemoved.body}</p>
      <div className="mt-4">
        <CreatePasswordForm email={session.email} next={nextPath} />
      </div>
      <p className="mt-4 text-sm">
        <Link
          href={nextPath ?? ROUTES.home}
          className="text-brand hover:text-brand-hover underline underline-offset-4"
        >
          {t.passwordRemoved.skip}
        </Link>
      </p>
    </AuthShell>
  );
}
