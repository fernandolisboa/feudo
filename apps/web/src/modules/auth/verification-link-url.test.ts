import { describe, expect, it } from "vitest";

import {
  confirmationPageUrl,
  confirmedSignInPath,
  expiredConfirmationPath,
  nextFromCallbackUrl,
  readSignUpNext,
} from "./verification-link-url";

const baseURL = "https://feudo.filx.app";

function signUpRequest(body: string): Request {
  return new Request(`${baseURL}/api/auth/sign-up/email`, { method: "POST", body });
}

describe("nextFromCallbackUrl", () => {
  it("reads an accepted destination out of the sign-in callback", () => {
    expect(nextFromCallbackUrl("/entrar?next=%2Fconvite%2Fabc")).toBe("/convite/abc");
  });

  it.each([
    "/entrar",
    "/entrar?next=https%3A%2F%2Fevil.example",
    "/entrar?next=%2F%2Fevil.example",
    "https://evil.example",
    "http://[",
    "",
    undefined,
  ])("has none for %s", (callbackURL) => {
    expect(nextFromCallbackUrl(callbackURL)).toBeNull();
  });
});

describe("confirmationPageUrl", () => {
  it("points at this app's own page, with the token and the destination", () => {
    expect(confirmationPageUrl(baseURL, "tok", null)).toBe(
      "https://feudo.filx.app/verificar-email/confirmar?token=tok",
    );
    expect(confirmationPageUrl(baseURL, "tok", "/convite/abc")).toBe(
      "https://feudo.filx.app/verificar-email/confirmar?token=tok&next=%2Fconvite%2Fabc",
    );
  });
});

describe("expiredConfirmationPath", () => {
  it("keeps the destination", () => {
    expect(expiredConfirmationPath(null)).toBe("/verificar-email?link=expirado");
    expect(expiredConfirmationPath("/convite/abc")).toBe(
      "/verificar-email?link=expirado&next=%2Fconvite%2Fabc",
    );
  });
});

describe("confirmedSignInPath", () => {
  it("keeps the destination", () => {
    expect(confirmedSignInPath(null)).toBe("/entrar?confirmado=1");
    expect(confirmedSignInPath("/convite/abc")).toBe("/entrar?confirmado=1&next=%2Fconvite%2Fabc");
  });
});

describe("readSignUpNext", () => {
  it("reads the destination the sign-up came with", async () => {
    const request = signUpRequest(JSON.stringify({ callbackURL: "/entrar?next=%2Fconvite%2Fabc" }));

    expect(await readSignUpNext(request)).toBe("/convite/abc");
  });

  it.each(["not json", "{}", '{"callbackURL":7}', "null"])("has none for %s", async (body) => {
    expect(await readSignUpNext(signUpRequest(body))).toBeNull();
  });

  it("has none without a request", async () => {
    expect(await readSignUpNext(undefined)).toBeNull();
  });
});
