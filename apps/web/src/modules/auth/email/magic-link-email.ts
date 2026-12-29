import { t } from "../strings";
import { renderEmail, type EmailCopy } from "./render";

export type MagicLinkEmail = EmailCopy;

export function buildMagicLinkEmail(
  url: string,
  expiresIn: string,
  removesPassword = false,
): MagicLinkEmail {
  const email = renderEmail(t.magicLinkEmail, { url, expiresIn });
  if (!removesPassword) {
    return email;
  }
  const warning = t.magicLinkEmail.passwordRemovalWarning;
  return {
    subject: email.subject,
    text: `${email.text}\n\n${warning}`,
    html: `${email.html}<p>${warning}</p>`,
  };
}
