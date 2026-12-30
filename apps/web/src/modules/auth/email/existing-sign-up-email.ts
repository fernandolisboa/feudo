import { EXISTING_SIGN_UP_QUERY } from "../existing-sign-up-link";
import { withNextPath } from "../next-redirect";
import { t } from "../strings";
import { renderEmail, type EmailCopy } from "./render";

// An unconfirmed address is never sent a confirmation link here: confirming
// takes the first sign-up's password, which whoever repeats it may not have.
export function buildExistingSignUpEmail(
  baseURL: string,
  emailVerified: boolean,
  next: string | null,
): EmailCopy {
  return emailVerified
    ? renderEmail(t.existingSignUpEmail, {
        signInUrl: withNextPath(`${baseURL}/entrar?${EXISTING_SIGN_UP_QUERY}`, next),
        resetUrl: withNextPath(`${baseURL}/esqueci-a-senha`, next),
      })
    : renderEmail(t.unconfirmedSignUpEmail, {
        resetUrl: withNextPath(`${baseURL}/esqueci-a-senha`, next),
        magicLinkUrl: withNextPath(`${baseURL}/entrar/link-magico?${EXISTING_SIGN_UP_QUERY}`, next),
      });
}
