import type { Metadata } from "next";
import Link from "next/link";

import { interpolateAll } from "@/lib/interpolate";

import {
  AuthShell,
  getCurrentSession,
  redirectIfAccountDeletionPending,
  redirectIfTermsOutdated,
  SignedInAs,
} from "@/modules/auth";
import { AcceptInvitationButton, getInvitationPreview, t } from "@/modules/households";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: `${t.inviteAcceptPage.title} · Feudo` };

const linkClassName = "text-brand hover:text-brand-hover underline underline-offset-4";

export default async function InviteAcceptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  const next = `/convite/${id}`;

  if (!session) {
    return (
      <AuthShell title={t.inviteAcceptPage.title}>
        <p className="text-sm">{t.inviteAcceptPage.signedOutPrompt}</p>
        <div className="mt-4 flex flex-col gap-2">
          <Link
            href={`/entrar?next=${encodeURIComponent(next)}`}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.inviteAcceptPage.signInLink}
          </Link>
          <Link
            href={`/registrar?next=${encodeURIComponent(next)}`}
            className="text-brand hover:text-brand-hover underline underline-offset-4"
          >
            {t.inviteAcceptPage.signUpLink}
          </Link>
        </div>
      </AuthShell>
    );
  }

  redirectIfTermsOutdated(session, next);
  const preview = await getInvitationPreview(id, session);

  switch (preview.status) {
    case "ok":
      return (
        <AuthShell title={t.inviteAcceptPage.title}>
          <p className="text-sm">
            {interpolateAll(t.inviteAcceptPage.description, {
              householdName: preview.householdName,
              role: t.casa.roles[preview.role],
            })}
          </p>
          <div className="mt-4">
            <AcceptInvitationButton invitationId={id} />
          </div>
        </AuthShell>
      );
    case "already_member":
      return (
        <AuthShell title={t.inviteAcceptPage.title}>
          <p className="text-sm">
            {interpolateAll(t.inviteAcceptPage.alreadyMember, {
              householdName: preview.householdName,
            })}
          </p>
          <p className="mt-4 text-sm">
            <Link href={ROUTES.home} className={linkClassName}>
              {t.inviteAcceptPage.goToApp}
            </Link>
          </p>
        </AuthShell>
      );
    case "wrong_email":
      return (
        <AuthShell title={t.inviteAcceptPage.title}>
          <p className="text-sm">{t.inviteAcceptPage.wrongEmail}</p>
          <div className="mt-4">
            <SignedInAs email={session.email} next={next} />
          </div>
        </AuthShell>
      );
    case "not_found":
    case "unauthenticated":
    case "failed":
      return (
        <AuthShell title={t.inviteAcceptPage.title}>
          <p className="text-sm">
            {preview.status === "failed"
              ? t.inviteAcceptPage.loadFailed
              : t.inviteAcceptPage.notFound}
          </p>
          <div className="mt-4 flex flex-col gap-2 text-sm">
            {preview.status === "failed" ? (
              <a href={next} className={linkClassName}>
                {t.inviteAcceptPage.retry}
              </a>
            ) : null}
            <Link href={ROUTES.home} className={linkClassName}>
              {t.inviteAcceptPage.goToApp}
            </Link>
          </div>
        </AuthShell>
      );
  }
}
