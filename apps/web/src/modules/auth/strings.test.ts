import { describe, expect, it } from "vitest";

import { EMAIL_QUOTA_LIMITS } from "./email-quota";
import { t } from "./strings";

describe("copy that follows a request for an auth email", () => {
  const limit = `no máximo ${String(EMAIL_QUOTA_LIMITS.auth)} destes e-mails por hora`;

  it.each([
    ["magic link", t.magicLink.sent],
    ["password reset", t.forgotPassword.sent],
    ["resent confirmation", t.verifyEmail.resent],
    ["sign-up", t.verifyEmail.body],
  ])("states the hourly limit instead of promising a send (%s)", (_message, copy) => {
    expect(copy).toContain(limit);
    expect(copy).toContain("espere uma hora");
    expect(copy).not.toMatch(/enviamos|chega/i);
  });
});

describe("a password refused on the confirmation page", () => {
  it("says which password counts for a repeated sign-up and keeps the email link", () => {
    expect(t.confirmEmail.notThisPassword).toContain("vale a senha da primeira");
    expect(t.confirmEmail.notThisPassword).toContain("link por e-mail abaixo");
  });
});
