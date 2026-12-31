import { expect, test } from "@playwright/test";

import { signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

test("Bancos on a phone: short page, score and joint-account answer in sight", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);

  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerifyAndSignIn(page, request, baseURL, {
    name: "Phone E2E",
    email: uniqueEmail("banks-phone"),
    password: "correct-horse-battery-staple",
  });
  await page.goto("/bancos");

  await expect(page.getByRole("heading", { level: 1, name: /conta conjunta/ })).toBeVisible();
  const candidate = page.getByRole("article").first();
  await expect(candidate.getByRole("button", { name: /^Nota \d+ de 100/ })).toBeVisible();
  await expect(candidate.getByRole("heading", { name: "A favor" })).toBeHidden();
  await candidate.getByRole("button", { name: /^A favor e contra/ }).click();
  await expect(candidate.getByRole("heading", { name: "A favor" })).toBeVisible();
  await candidate.getByRole("button", { name: /^A favor e contra/ }).click();

  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThan(3500);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(candidate.getByRole("heading", { name: "A favor" })).toBeVisible();
  await expect(candidate.getByRole("button", { name: /^A favor e contra/ })).toBeHidden();
});
