import type { Metadata } from "next";
import { AuthShell } from "@/modules/auth";
import { OfflineFallbackView, t } from "@/modules/shell";

export const metadata: Metadata = { title: `${t.offline.fallbackTitle} · Feudo` };

export default function OfflineFallbackPage() {
  return (
    <AuthShell title={t.offline.fallbackTitle}>
      <OfflineFallbackView />
    </AuthShell>
  );
}
