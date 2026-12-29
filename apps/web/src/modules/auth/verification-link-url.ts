import { z } from "zod";

import { sanitizeNextPath } from "./next-redirect";

const CONFIRM_EMAIL_ROUTE = "/verificar-email/confirmar";
const signUpBodySchema = z.object({ callbackURL: z.string() });

export function nextFromCallbackUrl(callbackURL: string | null | undefined): string | null {
  if (!callbackURL) {
    return null;
  }
  const url = URL.parse(callbackURL, "http://localhost");
  return sanitizeNextPath(url?.searchParams.get("next"));
}

export function confirmationPageUrl(baseURL: string, token: string, next: string | null): string {
  const url = new URL(CONFIRM_EMAIL_ROUTE, baseURL);
  url.searchParams.set("token", token);
  if (next) {
    url.searchParams.set("next", next);
  }
  return url.toString();
}

export function expiredConfirmationPath(next: string | null): string {
  const path = "/verificar-email?link=expirado";
  return next ? `${path}&next=${encodeURIComponent(next)}` : path;
}

export function confirmedSignInPath(next: string | null): string {
  const path = "/entrar?confirmado=1";
  return next ? `${path}&next=${encodeURIComponent(next)}` : path;
}

export async function readSignUpNext(request: Request | undefined): Promise<string | null> {
  if (!request) {
    return null;
  }
  try {
    const body = signUpBodySchema.safeParse(await request.clone().json());
    return body.success ? nextFromCallbackUrl(body.data.callbackURL) : null;
  } catch {
    return null;
  }
}
