import { expect, test } from "@playwright/test";

import { signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

// The preview runs DATA_PROVIDER=fake: any client id and secret are accepted
// and this item id resolves to the "Banco Fixture" fixtures
// (src/modules/sync/provider/fake-fixtures.ts).
const FAKE_ITEM_BANCO_FIXTURE = "0f1e2d3c-4b5a-4a6b-8c7d-8e9f0a1b2c3d";
const FAKE_ITEM_BANCO_RECONNECTED = "9f8e7d6c-5b4a-4938-8271-605f4e3d2c1b";

test("consent, wizard, synced accounts, relabel, Item ID swap and credential removal", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);

  const member = {
    name: "Bank E2E",
    email: uniqueEmail("bank-connection"),
    password: "correct-horse-battery-staple",
  };

  await page.setViewportSize({ width: 1280, height: 900 });
  await signUpVerifyAndSignIn(page, request, baseURL, member);

  await page.getByRole("link", { name: "Finanças" }).click();
  await expect(page).toHaveURL(/\/financas$/);
  await page.getByRole("link", { name: "Contas", exact: true }).click();
  await expect(page.getByText("Nenhuma conta ainda.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Conectar banco" }).click();
  await expect(page).toHaveURL(/\/conectar-banco$/);

  await expect(page.getByRole("heading", { name: "Antes de conectar um banco" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("heading", { name: "Configure o Meu Pluggy" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir o Meu Pluggy" })).toHaveAttribute(
    "href",
    "https://meu.pluggy.ai",
  );
  await expect(page.getByRole("link", { name: "Abrir o Pluggy Dashboard" })).toHaveAttribute(
    "href",
    "https://dashboard.pluggy.ai",
  );
  await page.getByRole("button", { name: "Já tenho minhas credenciais" }).click();

  await expect(page.getByRole("heading", { name: "Cole suas credenciais" })).toBeVisible();
  await page.getByLabel("Client id").fill("e2e-client-id");
  await page.getByLabel("Client secret").fill("e2e-client-secret");
  await page.getByLabel("Item ID da conexão").fill(FAKE_ITEM_BANCO_FIXTURE);
  await page.getByLabel("Nome do banco").fill("Banco E2E");
  await page.getByRole("button", { name: "Conectar e sincronizar" }).click();

  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("link", { name: "Finanças" }).click();
  await expect(page).toHaveURL(/\/financas$/);
  await page.getByRole("link", { name: "Contas", exact: true }).click();
  await expect(page).toHaveURL(/\/financas\/contas$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /^A casa tem \d+ contas\.$/ }),
  ).toBeVisible();
  await expect(page.getByText("Banco E2E").first()).toBeVisible();
  const contaCorrente = page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: "Ações: Conta corrente" }) });
  await expect(contaCorrente).toContainText("R$ 1.234,56");
  await expect(contaCorrente).toContainText("Conta individual");
  await expect(page.getByRole("row", { name: /CDB Fixture 110% CDI/ })).toContainText(
    "Investimento",
  );
  await expect(page.getByRole("heading", { name: "Contas em outras moedas" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Conta global/ })).toContainText("US$ 120,00");
  await expect(page.getByText("Credenciais do Meu Pluggy salvas em")).toBeVisible();
  await expect(page.getByText("e2e-client-secret")).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 740 });
  await contaCorrente.getByRole("button", { name: "Ações: Conta corrente" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitem", { name: "Marcar como conjunta ou compartilhada" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  const sharing = page.getByRole("dialog");
  const kind = sharing.getByRole("combobox", { name: "Tipo" });
  await kind.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Conta conjunta" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(kind).toContainText("Conta compartilhada");
  await sharing.getByLabel("Compartilhada desde").fill("2026-03-10");
  await sharing.getByRole("button", { name: "Salvar" }).press("Enter");
  await expect(sharing).toHaveCount(0);
  await expect(contaCorrente).toContainText("Conta compartilhada");
  await expect(contaCorrente).toContainText("desde 10/03/2026");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.getByRole("button", { name: "Renomear" }).click();
  await page.getByLabel("Nome do banco").fill("Banco E2E Renomeado");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Banco E2E Renomeado").first()).toBeVisible();

  const headline = await page.getByRole("heading", { level: 1 }).innerText();
  await page.getByRole("button", { name: "Adicionar conexão" }).click();
  await page.getByLabel("Item ID da conexão").fill(FAKE_ITEM_BANCO_RECONNECTED);
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Adicionar e sincronizar" }).click();
  await expect(page.getByRole("dialog")).toContainText("use Trocar Item ID nela");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Trocar Item ID" }).click();
  await page.getByLabel("Novo Item ID").fill(FAKE_ITEM_BANCO_RECONNECTED);
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Trocar e sincronizar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(headline);
  await expect(contaCorrente).toHaveCount(1);
  await expect(contaCorrente).toContainText("Conta compartilhada");

  await page.getByRole("button", { name: "Remover credenciais" }).click();
  await page.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(page.getByText("Você não tem credenciais do Meu Pluggy salvas.")).toBeVisible();
  await expect(page.getByText("Sincronização interrompida")).toBeVisible();
  await expect(contaCorrente).toBeVisible();
});
