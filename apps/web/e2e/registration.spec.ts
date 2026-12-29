import { expect, test } from "@playwright/test";

import {
  confirmEmail,
  createHouseholdOnboarding,
  lastEmailLink,
  signUp,
  submitExpectingAnswer,
  uniqueEmail,
  NO_ACCOUNTS_HEADLINE,
} from "./support/auth";

test("sign-up, verification, login, onboarding and sign-out", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  // Shares Better Auth's sign-up/sign-in rate-limit window with the other
  // e2e files (support/auth.ts); give a collision's retry room to land.
  test.setTimeout(180_000);

  const credentials = {
    name: "Playwright User",
    email: uniqueEmail("registration"),
    password: "correct-horse-battery-staple",
  };
  await signUp(page, credentials);
  const confirmationLink = await lastEmailLink(request, baseURL, credentials.email);

  await page.goto("/entrar");
  await submitExpectingAnswer(
    page,
    "/entrar",
    async () => {
      await page.getByLabel("E-mail").fill(credentials.email);
      await page.getByLabel("Senha").fill(credentials.password);
    },
    "Entrar",
    "Confirme seu e-mail antes de entrar.",
  );
  await expect(page.getByRole("button", { name: "Reenviar e-mail" })).toBeVisible();

  await page.goto(confirmationLink);
  await submitExpectingAnswer(
    page,
    confirmationLink,
    async () => {
      await page.getByLabel("Senha").fill("not-the-password-of-this-sign-up");
    },
    "Confirmar e entrar",
    "Esta não é a senha deste cadastro.",
  );

  await confirmEmail(page, confirmationLink, credentials);
  await createHouseholdOnboarding(page, "Casa do Playwright");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: NO_ACCOUNTS_HEADLINE })).toBeVisible();

  await page.getByRole("button", { name: "Playwright User" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();

  await expect(page).toHaveURL(/\/entrar/);
});
