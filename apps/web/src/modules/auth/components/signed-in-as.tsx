import { interpolate } from "@/lib/interpolate";
import { t } from "../strings";
import { SwitchAccountButton } from "./switch-account-button";

export function SignedInAs({ email, next }: { email: string; next?: string }) {
  return (
    <div className="flex flex-col items-start">
      <p className="text-muted-foreground text-sm break-all">
        {interpolate(t.userMenu.signedInAs, "{email}", email)}
      </p>
      <SwitchAccountButton next={next} />
    </div>
  );
}
