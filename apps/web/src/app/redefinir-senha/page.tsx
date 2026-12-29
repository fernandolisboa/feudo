import type { Metadata } from "next";
import { AuthShell, ResetPasswordFlow, sanitizeNextPath, t } from "@/modules/auth";

export const metadata: Metadata = { title: `${t.resetPassword.title} · Feudo` };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const { token, next } = await searchParams;

  return (
    <AuthShell title={t.resetPassword.title}>
      <ResetPasswordFlow token={token} next={sanitizeNextPath(next)} />
    </AuthShell>
  );
}
