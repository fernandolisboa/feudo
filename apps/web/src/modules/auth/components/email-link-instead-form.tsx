"use client";

import { requestMagicLinkAction } from "../actions";
import { t } from "../strings";
import { EmailActionForm } from "./email-action-form";

export function EmailLinkInsteadForm({ email, next }: { email: string; next?: string | null }) {
  return (
    <EmailActionForm
      action={requestMagicLinkAction}
      label={t.confirmEmail.sendLink}
      variant="outline"
      email={email}
      next={next}
    >
      <p className="text-muted-foreground text-sm">{t.confirmEmail.linkInstead}</p>
    </EmailActionForm>
  );
}
