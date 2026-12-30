import { describe, expect, it } from "vitest";

import { EXISTING_SIGN_UP_QUERY as flag } from "../existing-sign-up-link";
import { buildExistingSignUpEmail } from "./existing-sign-up-email";

const baseURL = "https://feudo.filx.app";
const next = "/convite/abc";
const query = "?next=%2Fconvite%2Fabc";

describe("buildExistingSignUpEmail", () => {
  it("carries the invite on every link of a confirmed sign-up", () => {
    const email = buildExistingSignUpEmail(baseURL, true, next);

    expect(email.text).toContain(`${baseURL}/entrar?${flag}&next=%2Fconvite%2Fabc`);
    expect(email.html).toContain(`href="${baseURL}/entrar?${flag}&amp;next=%2Fconvite%2Fabc"`);
    expect(email.text).toContain(`${baseURL}/esqueci-a-senha${query}`);
    expect(email.html).toContain(`href="${baseURL}/esqueci-a-senha${query}"`);
  });

  it("offers an unconfirmed sign-up a new password first, then the email link, both with the invite", () => {
    const email = buildExistingSignUpEmail(baseURL, false, next);

    for (const body of [email.text, email.html]) {
      const reset = body.indexOf(`${baseURL}/esqueci-a-senha${query}`);
      const magicLink = body.indexOf(`${baseURL}/entrar/link-magico?${flag}`);
      expect(reset).toBeGreaterThan(-1);
      expect(magicLink).toBeGreaterThan(reset);
    }
    expect(email.html).toContain(`href="${baseURL}/esqueci-a-senha${query}"`);
    expect(email.text).toContain(`${baseURL}/entrar/link-magico?${flag}&next=%2Fconvite%2Fabc`);
    expect(email.html).toContain(
      `href="${baseURL}/entrar/link-magico?${flag}&amp;next=%2Fconvite%2Fabc"`,
    );
  });

  it("adds nothing to the links without one", () => {
    expect(buildExistingSignUpEmail(baseURL, true, null).text).not.toContain("next=");
  });

  it("flags the sign-in pages without naming the address", () => {
    expect(buildExistingSignUpEmail(baseURL, true, null).text).toContain(
      `${baseURL}/entrar?${flag}\n`,
    );
    expect(buildExistingSignUpEmail(baseURL, false, null).text).toContain(
      `${baseURL}/entrar/link-magico?${flag}\n`,
    );
  });
});
