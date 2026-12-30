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
  // Both pages otherwise send a signed-in browser straight home. The flag names no address.
  const existing = "?cadastro=existente";
  return emailVerified
    ? renderEmail(t.existingSignUpEmail, {
        signInUrl: withNextPath(`${baseURL}/entrar${existing}`, next),
        resetUrl: withNextPath(`${baseURL}/esqueci-a-senha`, next),
      })
    : renderEmail(t.unconfirmedSignUpEmail, {
        resetUrl: withNextPath(`${baseURL}/esqueci-a-senha`, next),
        magicLinkUrl: withNextPath(`${baseURL}/entrar/link-magico${existing}`, next),
      });
}
