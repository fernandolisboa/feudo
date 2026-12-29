import { sanitizeNextPath, withNextPath } from "./next-redirect";

export const PASSWORD_REMOVED_ROUTE = "/entrar/senha-removida";

export function offerNewPasswordAfter(magicLinkUrl: string): string {
  const url = new URL(magicLinkUrl);
  const next = sanitizeNextPath(url.searchParams.get("callbackURL"));
  url.searchParams.set("callbackURL", withNextPath(PASSWORD_REMOVED_ROUTE, next));
  return url.toString();
}
