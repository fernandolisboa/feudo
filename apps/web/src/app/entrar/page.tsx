import { redirect } from "next/navigation";

import {
  AuthShell,
  ClearOfflineCopies,
  SignInForm,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  resumeAuthorizationPath,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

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
