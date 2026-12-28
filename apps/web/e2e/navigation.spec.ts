import { expect, test, type Page } from "@playwright/test";

import { signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

const THEMES = ["caderno", "painel", "sala", "varanda", "nitido", "lamparina", "cofre"];

const OLD_ADDRESSES = [
  { from: "/visao-geral?mes=2026-09", to: "/financas?mes=2026-09", part: "Visão geral" },
  { from: "/?aba=contas", to: "/financas/contas", part: "Contas" },
  { from: "/reserva", to: "/financas/reserva", part: "Reserva" },
  { from: "/bancos?aba=pesos", to: "/criterios", part: "Critérios" },
  { from: "/categorizar?aba=vinculos", to: "/transacoes/vinculos", part: "Vínculos" },
  { from: "/categorias", to: "/transacoes/regras", part: "Regras" },
  { from: "/casa?aba=analista", to: "/configuracoes/ia", part: "IA" },
  {
    from: "/preferencias?exportacao=limite",
    to: "/configuracoes/privacidade?exportacao=limite",
    part: "Privacidade",
  },
];

const MENU = [
  { item: "Nosso banco", url: /\/$/, parts: ["Indicação", "Bancos", "Critérios", "Análises"] },
  { item: "Finanças", url: /\/financas$/, parts: ["Visão geral", "Contas", "Reserva"] },
  {
    item: "Transações",
    url: /\/transacoes$/,
    parts: ["Todas", "Categorizar", "Vínculos", "Regras"],
  },
  {
    item: "Configurações",
    url: /\/configuracoes$/,
    parts: ["Pessoas", "Preferências", "IA", "Privacidade"],
  },
];

const currentPart = (page: Page) => page.locator("main nav [aria-current=page]");

// The document may not scroll sideways, and every part label must be whole and
// inside the screen.
async function misfits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const overflow = document.documentElement.scrollWidth - viewport;
    const problems = overflow > 0 ? [`document overflows by ${String(overflow)}px`] : [];
    for (const link of document.querySelectorAll<HTMLElement>("main nav a, .app-shell-tabbar a")) {
      const rect = link.getBoundingClientRect();
      const outside = rect.left < 0 || rect.right > viewport + 0.5;
      const clipped = [link, ...link.querySelectorAll<HTMLElement>("span")].some(
        (element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth,
      );
      if (outside || clipped) problems.push(`"${link.textContent}" does not fit`);
    }
    return problems;
  });
}

test("old addresses, the four menu items, their parts and the fit at 360px", async ({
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
    name: "Navigation E2E",
    email: uniqueEmail("navigation"),
    password: "correct-horse-battery-staple",
  });
  const sidebar = page.locator('nav.app-shell-nav[data-shell="sidebar"]');

  await test.step("old addresses land on the new screens", async () => {
    for (const { from, to, part } of OLD_ADDRESSES) {
      await page.goto(from);
      expect(page.url(), from).toBe(new URL(to, baseURL).href);
      await expect(currentPart(page), from).toHaveText(part);
    }
  });

  await test.step("the menu has four items, each opening its parts", async () => {
    await expect(sidebar.getByRole("link")).toHaveText(MENU.map(({ item }) => item));
    for (const { item, url, parts } of MENU) {
      await sidebar.getByRole("link", { name: item }).click();
      await expect(page).toHaveURL(url);
      await expect(sidebar.locator("[aria-current=page]")).toHaveText(item);
      await expect(page.locator("main nav a")).toHaveText(parts);
    }
  });

  await test.step("moving between parts keeps the row and marks the open one", async () => {
    await sidebar.getByRole("link", { name: "Nosso banco" }).click();
    for (const [part, path] of [
      ["Bancos", "/bancos"],
      ["Critérios", "/criterios"],
      ["Análises", "/analises"],
      ["Indicação", "/"],
    ] as const) {
      await page.getByRole("main").getByRole("link", { name: part, exact: true }).click();
      await expect(page).toHaveURL(new URL(path, baseURL).href);
      await expect(currentPart(page)).toHaveText(part);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  await test.step("everything fits at 360px in every theme", async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const path of ["/", "/financas", "/transacoes", "/configuracoes"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      for (const theme of THEMES) {
        await page.evaluate(async (name) => {
          document.documentElement.setAttribute("data-theme", name);
          await document.fonts.ready;
        }, theme);
        expect(await misfits(page), `${path} in ${theme}`).toEqual([]);
      }
    }
  });
});
