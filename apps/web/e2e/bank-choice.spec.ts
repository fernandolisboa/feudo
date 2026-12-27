import { expect, test } from "@playwright/test";

import { signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

// The preview runs DATA_PROVIDER=fake and AI_PROVIDER=fake: "Banco Fixture" is
// a bank Feudo does not recognize, and the canned analyst picks the first
// eligible bank without any call to a model.
const FAKE_ITEM_BANCO_FIXTURE = "0f1e2d3c-4b5a-4a6b-8c7d-8e9f0a1b2c3d";

test("Nosso banco: connect, ask for the analysis, read the choice and compare", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);

  await page.setViewportSize({ width: 1280, height: 900 });
  await signUpVerifyAndSignIn(page, request, baseURL, {
    name: "Choice E2E",
    email: uniqueEmail("bank-choice"),
    password: "correct-horse-battery-staple",
  });

  await expect(
    page.getByRole("heading", {
      name: "Conecte um banco para o Feudo escolher com os números de vocês.",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Conectar banco" }).first().click();
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Já tenho minhas credenciais" }).click();
  await page.getByLabel("Client id").fill("e2e-client-id");
  await page.getByLabel("Client secret").fill("e2e-client-secret");
  await page.getByLabel("Item ID da conexão").fill(FAKE_ITEM_BANCO_FIXTURE);
  await page.getByLabel("Nome do banco").fill("Banco E2E");
  await page.getByRole("button", { name: "Conectar e sincronizar" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("button", { name: "Pedir a análise da IA" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: /^Para a conta conjunta de vocês, [oa] / }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: /^Em segundo, [oa] / })).toBeVisible();
  await expect(page.getByRole("heading", { name: "O que pode mudar a resposta" })).toBeVisible();
  await expect(page.getByText("Banco E2E").first()).toBeVisible();

  await page.getByRole("link", { name: "Comparar os bancos" }).click();
  await expect(page).toHaveURL(/\/bancos$/);
});
