import { describe, expect, it } from "vitest";

import { buildExistingSignUpEmail } from "./existing-sign-up-email";

const baseURL = "https://feudo.filx.app";
const next = "/convite/abc";
const query = "?next=%2Fconvite%2Fabc";

describe("buildExistingSignUpEmail", () => {
  it("carries the invite on every link of a confirmed sign-up", () => {
    const email = buildExistingSignUpEmail(baseURL, true, next);

    for (const path of ["/entrar", "/esqueci-a-senha"]) {
      expect(email.text).toContain(`${baseURL}${path}${query}`);
      expect(email.html).toContain(`href="${baseURL}${path}${query}"`);
    }
  });

  it("offers an unconfirmed sign-up a new password first, then the email link, both with the invite", () => {
    const email = buildExistingSignUpEmail(baseURL, false, next);

    for (const body of [email.text, email.html]) {
      const reset = body.indexOf(`${baseURL}/esqueci-a-senha${query}`);
      const magicLink = body.indexOf(`${baseURL}/entrar/link-magico${query}`);
      expect(reset).toBeGreaterThan(-1);
      expect(magicLink).toBeGreaterThan(reset);
    }
    expect(email.html).toContain(`href="${baseURL}/esqueci-a-senha${query}"`);
    expect(email.html).toContain(`href="${baseURL}/entrar/link-magico${query}"`);
  });

  it("adds nothing to the links without one", () => {
    expect(buildExistingSignUpEmail(baseURL, true, null).text).not.toContain("next=");
  });
});
