import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  AuthShell,
  ClearOfflineCopies,
  confirmedSignInPath,
  ConfirmEmailForm,
  EmailLinkInsteadForm,
  expiredConfirmationPath,
  getCurrentSession,
  readConfirmation,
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

  const confirmation = await readConfirmation(token);
  if (confirmation.status === "not_found") {
    redirect(expiredConfirmationPath(nextPath));
  }

  const session = await getCurrentSession();
  if (session?.email.toLowerCase() === confirmation.email.toLowerCase()) {
    redirect(nextPath ?? ROUTES.home);
  }
  if (confirmation.status === "confirmed") {
    redirect(confirmedSignInPath(nextPath));
  }

  return (
    <AuthShell title={t.verifyEmail.title}>
      <ClearOfflineCopies />
      <ConfirmEmailForm email={confirmation.email} token={token} next={nextPath} />
      <div className="border-border mt-6 border-t pt-4">
        <EmailLinkInsteadForm email={confirmation.email} next={nextPath} />
      </div>
    </AuthShell>
  );
}
