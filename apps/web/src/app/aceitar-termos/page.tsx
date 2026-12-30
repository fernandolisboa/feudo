import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { interpolate } from "@/lib/interpolate";
import {
  AcceptTermsForm,
  getCurrentSession,
  hasAcceptedCurrentTerms,
  redirectIfAccountDeletionPending,
  sanitizeNextPath,
  SignedInAs,
  t,
  TERMS_ACCEPTANCE_ROUTE,
  TERMS_NOT_ACCEPTED,
  TERMS_VERSION,
  withNextPath,
} from "@/modules/auth";
import {
  ArcaConnectionSection,
  DeleteAccountSection,
  ExportDataSection,
  getArcaConnectionView,
  getDeleteAccountSectionProps,
  t as privacyT,
} from "@/modules/privacy";
import { ROUTES } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const session = await getCurrentSession();
  const title =
    session?.termsVersion === TERMS_NOT_ACCEPTED
      ? t.acceptTerms.unconfirmedTitle
      : t.acceptTerms.title;
  return { title: `${title} · Feudo` };
}

export default async function AcceptTermsPage({
  searchParams,
}: {
  searchParams: Promise<{ exportacao?: string; next?: string }>;
}) {
  const { exportacao, next } = await searchParams;
  const nextPath = sanitizeNextPath(next);
  const session = await getCurrentSession();
  await redirectIfAccountDeletionPending(session);
  if (!session) {
    redirect(withNextPath("/entrar", nextPath));
  }
  if (hasAcceptedCurrentTerms(session)) {
    redirect(nextPath ?? ROUTES.home);
  }

  const unconfirmed = session.termsVersion === TERMS_NOT_ACCEPTED;
  const deleteAccount = await getDeleteAccountSectionProps(session);
  const arcaConnection = session.householdId
    ? await getArcaConnectionView({ ...session, householdId: session.householdId })
    : null;

  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-6 px-4 py-12">
      <span className="font-heading text-foreground text-lg">Feudo</span>
      <div className="border-border bg-card w-full max-w-sm rounded-lg border p-6">
        <h1 className="font-heading text-foreground text-[34px]">
          {unconfirmed ? t.acceptTerms.unconfirmedTitle : t.acceptTerms.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {unconfirmed ? t.acceptTerms.unconfirmedBody : t.acceptTerms.body}
        </p>
        <p className="text-muted-foreground mt-1 text-xs">
          {interpolate(t.acceptTerms.version, "{version}", TERMS_VERSION)}
        </p>
        <div className="mt-6">
          <AcceptTermsForm
            viewerId={session.userId}
            next={nextPath}
            nameToConfirm={unconfirmed ? session.name : undefined}
          />
        </div>
        <div className="mt-4">
          <SignedInAs email={session.email} next={nextPath ?? undefined} />
        </div>
        <p className="text-muted-foreground mt-6 text-sm">
          {session.householdId ? t.acceptTerms.refuse : t.acceptTerms.refuseWithoutHousehold}
        </p>
      </div>
      {session.householdId ? (
        <section className="border-border bg-card w-full max-w-sm rounded-lg border p-6">
          <h2 className="font-heading text-lg">{privacyT.exportData.sectionTitle}</h2>
          <div className="mt-3">
            <ExportDataSection
              limitReached={exportacao === "limite"}
              from={TERMS_ACCEPTANCE_ROUTE}
            />
          </div>
        </section>
      ) : null}
      {session.householdId ? <ArcaConnectionSection connection={arcaConnection} compact /> : null}
      <DeleteAccountSection {...deleteAccount} compact />
    </main>
  );
}
