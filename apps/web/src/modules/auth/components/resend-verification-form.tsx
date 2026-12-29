"use client";

import { resendVerificationAction } from "../actions";
import { t } from "../strings";
import { EmailActionForm } from "./email-action-form";

export function ResendVerificationForm({ email, next }: { email: string; next?: string | null }) {
  return (
    <EmailActionForm
      action={resendVerificationAction}
      label={t.verifyEmail.resend}
      variant="outline"
      email={email}
      next={next}
    />
  );
}
