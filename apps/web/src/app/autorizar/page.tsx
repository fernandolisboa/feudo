import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { interpolate } from "@/lib/interpolate";
import { AuthShell, SwitchAccountButton } from "@/modules/auth";
import { ArcaConsentForm, getArcaConsentPage, t } from "@/modules/privacy";

export const metadata: Metadata = {
  title: `${t.arcaConsent.pageTitle} · Feudo`,
  robots: { index: false, follow: false },
};

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const page = await getArcaConsentPage(await searchParams);

  switch (page.status) {
    case "redirect":
      redirect(page.to);
    case "expired":
      return (
        <AuthShell title={t.arcaConsent.expiredTitle}>
          <p className="text-sm">{t.arcaConsent.expired}</p>
        </AuthShell>
      );
    case "consent":
      return (
        <AuthShell title={interpolate(t.arcaConsent.title, "{app}", page.form.appName)}>
          <ArcaConsentForm
            {...page.form}
            switchAccount={<SwitchAccountButton next={page.resumePath} />}
          />
        </AuthShell>
      );
  }
}
