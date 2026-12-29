"use client";

import { requestPasswordResetAction } from "../actions";
import { t } from "../strings";
import { EmailActionForm } from "./email-action-form";

export function CreatePasswordForm({ email, next }: { email: string; next?: string | null }) {
  return (
    <EmailActionForm
      action={requestPasswordResetAction}
      label={t.passwordRemoved.create}
      email={email}
      next={next}
    />
  );
}
