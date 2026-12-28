import { redirect } from "next/navigation";

import {
  AuthShell,
  ClearOfflineCopies,
  SignInForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

export default async function SignInPage({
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
    <AuthShell title={t.signIn.title}>
      <ClearOfflineCopies />
      <SignInForm next={nextPath} />
    </AuthShell>
  );
}
