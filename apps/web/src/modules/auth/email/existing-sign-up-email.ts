import { t } from "../strings";
import { renderEmail, type EmailCopy } from "./render";

// An unconfirmed address is never sent a confirmation link here: that would
// confirm whatever password the first, unproven sign-up chose.
export function buildExistingSignUpEmail(baseURL: string, emailVerified: boolean): EmailCopy {
  return emailVerified
    ? renderEmail(t.existingSignUpEmail, {
        signInUrl: `${baseURL}/entrar`,
        resetUrl: `${baseURL}/esqueci-a-senha`,
      })
    : renderEmail(t.unconfirmedSignUpEmail, {
        magicLinkUrl: `${baseURL}/entrar/link-magico`,
      });
}
