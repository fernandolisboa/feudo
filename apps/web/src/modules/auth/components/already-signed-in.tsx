import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";
import { buttonVariants } from "@/ui/button";
import { t } from "../strings";
import { SwitchAccountButton } from "./switch-account-button";

export function AlreadySignedIn({ email, next }: { email: string; next?: string | null }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-muted-foreground text-sm break-all">
        {interpolate(t.userMenu.signedInAs, "{email}", email)}
      </p>
      {/* A plain anchor: `next` may be a route handler, which must not be prefetched. */}
      <a href={next ?? ROUTES.home} className={buttonVariants()}>
        {t.userMenu.goToApp}
      </a>
      <SwitchAccountButton next={next ?? undefined} />
    </div>
  );
}
