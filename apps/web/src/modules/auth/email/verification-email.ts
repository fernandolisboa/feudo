import { t } from "../strings";
import { renderEmail, type EmailCopy } from "./render";

export type VerificationEmail = EmailCopy;

export function buildVerificationEmail(url: string, expiresIn: string): VerificationEmail {
  return renderEmail(t.verificationEmail, { url, expiresIn });
}
