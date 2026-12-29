import { describe, expect, it } from "vitest";

import { buildVerificationEmail } from "./verification-email";

describe("buildVerificationEmail", () => {
  it("interpolates the url into text and html", () => {
    const email = buildVerificationEmail("https://feudo.filx.app/verify?token=abc", "1 hora");

    expect(email.subject).toBe("Confirme seu e-mail no Feudo");
    expect(email.text).toContain("https://feudo.filx.app/verify?token=abc");
    expect(email.html).toContain('href="https://feudo.filx.app/verify?token=abc"');
  });

  it("says the page asks for the sign-up's password, how long the link lasts and who may ignore it", () => {
    const email = buildVerificationEmail("https://feudo.filx.app/verify?token=abc", "1 hora");

    for (const part of [email.text, email.html]) {
      expect(part).toContain("senha criada no cadastro");
      expect(part).toContain("1 hora");
      expect(part).toContain("Se você não criou este cadastro, ignore este e-mail.");
    }
  });

  it("carries no user-controlled field other than the url, so it cannot be used to inject content", () => {
    const email = buildVerificationEmail("https://feudo.filx.app/verify?token=abc", "1 hora");

    expect(email.text).not.toContain("{name}");
    expect(email.html).not.toContain("{name}");
  });

  it("escapes ampersands in the url so the html link stays well-formed", () => {
    const email = buildVerificationEmail(
      "https://feudo.filx.app/verify?token=abc&callbackURL=/entrar",
      "1 hora",
    );

    expect(email.html).toContain(
      'href="https://feudo.filx.app/verify?token=abc&amp;callbackURL=/entrar"',
    );
    expect(email.text).toContain("https://feudo.filx.app/verify?token=abc&callbackURL=/entrar");
  });
});
