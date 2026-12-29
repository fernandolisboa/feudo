import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  AuthShell,
  ForgotPasswordForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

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
  if (session) {
    redirect(nextPath ?? ROUTES.home);
  }

  return (
    <AuthShell title={t.forgotPassword.title} subtitle={t.forgotPassword.subtitle}>
      <ForgotPasswordForm next={nextPath} />
    </AuthShell>
  );
}
