import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  AuthShell,
  ClearOfflineCopies,
  ConfirmEmailForm,
  EmailLinkInsteadForm,
  expiredConfirmationPath,
  getCurrentSession,
  readConfirmationToken,
  sanitizeNextPath,
  t,
} from "@/modules/auth";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: `${t.verifyEmail.title} · Feudo` };

export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const { token = "", next } = await searchParams;
  const nextPath = sanitizeNextPath(next);

  const claims = await readConfirmationToken(token);
  if (!claims) {
    redirect(expiredConfirmationPath(nextPath));
  }

  const session = await getCurrentSession();
  if (session?.email.toLowerCase() === claims.email.toLowerCase()) {
    redirect(nextPath ?? ROUTES.home);
  }

  return (
    <AuthShell title={t.verifyEmail.title}>
      <ClearOfflineCopies />
      <ConfirmEmailForm email={claims.email} token={token} next={nextPath} />
      <div className="border-border mt-6 border-t pt-4">
        <EmailLinkInsteadForm email={claims.email} next={nextPath} />
      </div>
    </AuthShell>
  );
}
