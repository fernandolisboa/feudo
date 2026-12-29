import { AuthShell } from "@/modules/auth";
import { NotFoundView, t, titleFor } from "@/modules/shell";

export const metadata = titleFor(t.notFound.title);

export default function NotFound() {
  return (
    <AuthShell title={t.notFound.title}>
      <NotFoundView />
    </AuthShell>
  );
}
