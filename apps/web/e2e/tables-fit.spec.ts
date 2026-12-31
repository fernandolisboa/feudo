import { expect, test, type Page } from "@playwright/test";

import { signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

// DATA_PROVIDER=fake on the preview: "Banco Fixture" brings checking, savings,
// a card, a foreign account and two investments (fake-fixtures.ts).
const FAKE_ITEM_BANCO_FIXTURE = "0f1e2d3c-4b5a-4a6b-8c7d-8e9f0a1b2c3d";

const PAGES = [
  "/financas/contas",
  "/transacoes?mes=2026-09",
  "/financas/reserva",
  "/bancos",
  "/configuracoes",
  "/configuracoes/privacidade",
];

// A short value (liquidity, a one-word tax rate) must stay on one line while
// the account name column still has room to wrap.
async function shortCells(page: Page): Promise<{ checked: number; wrapped: string[] }> {
  return page.evaluate(() => {
    const cells = [
      ...document.querySelectorAll(
        "[data-slot=table-cell][data-label=Liquidez], [data-slot=table-cell][data-label=IR]",
      ),
    ].filter(
      (cell) => !/\s/.test(cell.textContent.trim()) || cell.matches("[data-label=Liquidez]"),
    );
    const wrapped = cells
      .filter((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        return lines.size > 1;
      })
      .map((cell) => cell.textContent);
    return { checked: cells.length, wrapped };
  });
}

async function sidewaysOverflow(page: Page): Promise<number[]> {
  return page.evaluate(() => [
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ...[...document.querySelectorAll("[data-slot=table-container]")].map(
      (container) => container.scrollWidth - container.clientWidth,
    ),
  ]);
}

test("tables fit the screen: no sideways scroll, rows become cards on a phone", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);

  const member = {
    name: "Tables E2E",
    email: uniqueEmail("tables"),
    password: "correct-horse-battery-staple",
  };

  await page.setViewportSize({ width: 1280, height: 900 });
  await signUpVerifyAndSignIn(page, request, baseURL, member);

  await page.goto("/conectar-banco");
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Já tenho minhas credenciais" }).click();
  await page.getByLabel("Client id").fill("e2e-client-id");
  await page.getByLabel("Client secret").fill("e2e-client-secret");
  await page.getByLabel("Item ID da conexão").fill(FAKE_ITEM_BANCO_FIXTURE);
  await page.getByLabel("Nome do banco").fill("Banco Fixture com um nome bem comprido");
  await page.getByRole("button", { name: "Conectar e sincronizar" }).click();
  await expect(page).toHaveURL(/\/$/);

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator("[data-slot=table-container]:visible").first()).toBeVisible();
      for (const overflow of await sidewaysOverflow(page)) {
        expect(overflow, `${path} at ${String(width)}px`).toBeLessThanOrEqual(0);
      }
    }
  }

  // The widest theme on the narrowest phone, with synced data on screen.
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ["/financas", "/financas/contas", "/transacoes"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(async () => {
      document.documentElement.setAttribute("data-theme", "nitido");
      await document.fonts.ready;
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflow, `${path} at 360px in nitido`).toBeLessThanOrEqual(0);
  }

  await page.goto("/transacoes?de=2026-07-06&ate=2026-10-17");
  const period = page.locator("[data-tour='transactions.month'] span").first();
  await expect(period).toHaveText("06/07/2026 a 17/10/2026");
  // While the page streams in, the text already matches inside a hidden block.
  await expect(period).toBeVisible();
  const periodLines = await period.evaluate(async (label) => {
    document.documentElement.setAttribute("data-theme", "nitido");
    await document.fonts.ready;
    const range = document.createRange();
    range.selectNodeContents(label);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
  expect(periodLines, "period in nitido at 360px").toBe(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/transacoes?mes=2026-09");
  const searchBox = await page.getByRole("searchbox", { name: "Buscar transações" }).boundingBox();
  const periodForm = await page.getByRole("form", { name: "Período" }).boundingBox();
  expect(Math.abs((periodForm?.y ?? 0) - (searchBox?.y ?? -100))).toBeLessThan(24);
  await page.goto("/financas/contas");
  await expect(
    page.locator("[data-slot=table-container]:visible [data-slot=table-body] tr").first(),
  ).toHaveCSS("display", "table-row");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/financas/reserva");
  await expect(page.locator("[data-slot=table-container]:visible").first()).toBeVisible();
  const reserveCells = await shortCells(page);
  expect(reserveCells.checked).toBeGreaterThan(0);
  expect(reserveCells.wrapped).toEqual([]);

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/financas/contas");
  const accountRow = page
    .locator("[data-slot=table-container][data-stack]:visible [data-slot=table-body] tr")
    .first();
  await expect(accountRow).toHaveCSS("display", "grid");
});
