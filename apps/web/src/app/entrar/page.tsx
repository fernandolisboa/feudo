import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/ui/alert";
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

export const metadata: Metadata = { title: `${t.signIn.title} · Feudo` };

const VERIFICATION_ERRORS = new Set(["TOKEN_EXPIRED", "INVALID_TOKEN", "USER_NOT_FOUND"]);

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
  // A confirmation link that fails lands here with the reason in `error`.
  if (!params.client_id && VERIFICATION_ERRORS.has(String(params.error))) {
    const query = new URLSearchParams({ link: "expirado" });
    if (nextPath) {
      query.set("next", nextPath);
    }
    redirect(`/verificar-email?${query.toString()}`);
  }

  return (
    <AuthShell title={t.signIn.title}>
      <ClearOfflineCopies />
      {params.senha === "redefinida" ? (
        <Alert className="mb-4">
          <AlertDescription>{t.signIn.passwordSaved}</AlertDescription>
        </Alert>
      ) : null}
      <SignInForm next={nextPath} />
    </AuthShell>
  );
}
