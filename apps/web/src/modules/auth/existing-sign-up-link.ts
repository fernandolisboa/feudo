// Marks the links of the "you already have a sign-up" email, so that their pages
// do not send a signed-in browser straight home. It names no address.
const PARAM = "cadastro";
const VALUE = "existente";

export const EXISTING_SIGN_UP_QUERY = `${PARAM}=${VALUE}`;

export function isExistingSignUpLink(
  searchParams: Record<string, string | string[] | undefined>,
): boolean {
  return searchParams[PARAM] === VALUE;
}
