import { describe, expect, it } from "vitest";

import { buildInvitationEmail } from "./invitation-email";

describe("buildInvitationEmail", () => {
  it("interpolates household, inviter, role and url into text and html", () => {
    const email = buildInvitationEmail({
      url: "https://feudo.filx.app/convite/abc",
      householdName: "Casa da Ada",
      inviterName: "Ada",
      role: "admin",
      expiresIn: "24 horas",
    });

    expect(email.subject).toBe("Ada convidou você para a casa Casa da Ada no Feudo");
    expect(email.text).toContain("Ada convidou você para entrar na casa Casa da Ada");
    expect(email.text).toContain("como administrador");
    expect(email.text).toContain("https://feudo.filx.app/convite/abc");
    expect(email.text).toContain("24 horas");
    expect(email.html).toContain('href="https://feudo.filx.app/convite/abc"');
  });

  it("translates the member role to pt-BR", () => {
    const email = buildInvitationEmail({
      url: "https://feudo.filx.app/convite/abc",
      householdName: "Casa da Ada",
      inviterName: "Ada",
      role: "member",
      expiresIn: "24 horas",
    });

    expect(email.text).toContain("como membro");
  });

  it("escapes html-significant characters in a household or inviter name", () => {
    const email = buildInvitationEmail({
      url: "https://feudo.filx.app/convite/abc",
      householdName: "<b>Casa</b>",
      inviterName: "<script>alert(1)</script>",
      role: "member",
      expiresIn: "24 horas",
    });

    expect(email.html).not.toContain("<b>Casa</b>");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;b&gt;Casa&lt;/b&gt;");
  });

  const base = {
    url: "https://feudo.filx.app/convite/abc",
    role: "member",
    expiresIn: "24 horas",
  };

  it.each([
    [
      "the inviter's",
      { inviterName: "exemplo.com", householdName: "Casa da Ada" },
      "Convite para a casa Casa da Ada no Feudo",
      "Você recebeu um convite para entrar na casa Casa da Ada no Feudo como membro.",
    ],
    [
      "the household's",
      { inviterName: "Ada", householdName: "exemplo.com" },
      "Ada convidou você para uma casa no Feudo",
      "Ada convidou você para entrar em uma casa no Feudo como membro.",
    ],
    [
      "neither",
      { inviterName: "exemplo.com", householdName: "exemplo.com" },
      "Convite para uma casa no Feudo",
      "Você recebeu um convite para entrar em uma casa no Feudo como membro.",
    ],
  ])("leaves out a name that is not plain: %s", (_, names, subject, sentence) => {
    const email = buildInvitationEmail({ ...base, ...names });

    expect(email.subject).toBe(subject);
    expect(email.text).toContain(sentence);
    expect(`${email.subject} ${email.text} ${email.html}`).not.toContain("exemplo.com");
  });

  it("renders placeholders written inside both names as nothing but the no-names copy", () => {
    const email = buildInvitationEmail({
      ...base,
      inviterName: "exemplo{householdName}",
      householdName: ".com {url} {role}",
    });

    expect(email.subject).toBe("Convite para uma casa no Feudo");
    for (const part of [email.subject, email.text, email.html]) {
      expect(part).not.toContain("exemplo");
      expect(part).not.toContain(".com {");
    }
  });
});
