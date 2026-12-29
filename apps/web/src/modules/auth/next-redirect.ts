// Only ever redirects to a same-origin path this app itself renders after
// sign-in or email verification — never a client-supplied absolute URL
// (open redirect) and never anything outside the two routes that need it,
// /convite/:id and the authorization of a connected app (ADR-0016).
const INVITATION_PATH_PATTERN = /^\/convite\/[A-Za-z0-9_-]+$/;
// Only the characters URLSearchParams writes, so the query cannot carry a
// second path, host or header.
const AUTHORIZATION_PATH_PATTERN = /^\/api\/auth\/oauth2\/authorize\?[A-Za-z0-9*._+%&=-]+$/;
const MAX_AUTHORIZATION_PATH_LENGTH = 2048;

export function sanitizeNextPath(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  if (INVITATION_PATH_PATTERN.test(value)) {
    return value;
  }
  return value.length <= MAX_AUTHORIZATION_PATH_LENGTH && AUTHORIZATION_PATH_PATTERN.test(value)
    ? value
    : null;
}

export function withNextPath(path: string, next: string | null | undefined): string {
  if (!next) {
    return path;
  }
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}next=${encodeURIComponent(next)}`;
}

// FormData.get returns FormDataEntryValue (string | File | null); a hidden
// <input name="next"> only ever submits a string, but the File case is
// guarded explicitly rather than coerced with String(), which would stringify
// a File as "[object File]" instead of failing closed.
export function sanitizeNextPathFromFormData(formData: FormData): string | null {
  const value = formData.get("next");
  return sanitizeNextPath(typeof value === "string" ? value : null);
}
