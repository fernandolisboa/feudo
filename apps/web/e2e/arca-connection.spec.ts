import { createHash, randomBytes } from "node:crypto";

import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type PlaywrightWorkerArgs,
} from "@playwright/test";

import { signInWithPassword, signUpVerifyAndSignIn, uniqueEmail } from "./support/auth";

// Every environment but production registers only this client (ADR-0016).
const CLIENT_ID = "arca-preview";
const APP_ORIGIN = "http://localhost:3001";
const REDIRECT_URI = `${APP_ORIGIN}/v1/feudo/connection/callback`;
const SCOPES = "arca.balances arca.investments arca.income arca.names offline_access";
// See bank-connection.spec.ts.
const FAKE_ITEM_BANCO_FIXTURE = "0f1e2d3c-4b5a-4a6b-8c7d-8e9f0a1b2c3d";

type Attempt = { authorizePath: string; verifier: string; state: string };

function newAttempt(): Attempt {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("hex");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return { authorizePath: `/api/auth/oauth2/authorize?${query.toString()}`, verifier, state };
}

async function interceptCallback(page: Page): Promise<void> {
  await page.route(`${APP_ORIGIN}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<p>Arca</p>" }),
  );
}

async function callbackParams(page: Page): Promise<URLSearchParams> {
  await page.waitForURL((url) => url.origin === APP_ORIGIN);
  return new URL(page.url()).searchParams;
}

// The app's own server: no cookies and no test-only authorization header,
// which the default contexts send on every request.
function appServer(
  playwright: PlaywrightWorkerArgs["playwright"],
  baseURL: string,
): Promise<APIRequestContext> {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  return playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: bypass ? { "x-vercel-protection-bypass": bypass } : {},
  });
}

async function exchangeCode(
  server: APIRequestContext,
  attempt: Attempt,
  code: string,
): Promise<string> {
  const response = await server.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code,
      code_verifier: attempt.verifier,
    },
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { access_token: string }).access_token;
}

function readSummary(server: APIRequestContext, token: string) {
  return server.get("/api/arca/summary", { headers: { authorization: `Bearer ${token}` } });
}

async function connectFixtureBank(page: Page): Promise<void> {
  await page.goto("/conectar-banco");
  await page.getByRole("checkbox", { name: "Li e autorizo o Feudo" }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Já tenho minhas credenciais" }).click();
  await page.getByLabel("Client id").fill("e2e-client-id");
  await page.getByLabel("Client secret").fill("e2e-client-secret");
  await page.getByLabel("Item ID da conexão").fill(FAKE_ITEM_BANCO_FIXTURE);
  await page.getByLabel("Nome do banco").fill("Banco E2E");
  await page.getByRole("button", { name: "Conectar e sincronizar" }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("authorizes part of the summary, refuses a second request and disconnects", async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);
  const member = {
    name: "Arca E2E",
    email: uniqueEmail("arca-connection"),
    password: "correct-horse-battery-staple",
  };
  await signUpVerifyAndSignIn(page, request, baseURL, member);
  await connectFixtureBank(page);
  await interceptCallback(page);
  const server = await appServer(playwright, baseURL);

  const granted = newAttempt();
  await page.goto(granted.authorizePath);
  await expect(page.getByRole("heading", { name: "O Arca quer ler seus dados" })).toBeVisible();
  await expect(page.getByText(`Casa: Casa de ${member.name}`)).toBeVisible();
  await expect(page.getByText(`Conta: ${member.name} (${member.email})`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Trocar de conta" })).toBeVisible();
  for (const checkbox of await page.getByRole("checkbox").all()) {
    await expect(checkbox).not.toBeChecked();
  }
  await page.getByRole("button", { name: "Autorizar", exact: true }).click();
  await expect(
    page.getByText("Marque saldos, investimentos ou renda para autorizar."),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Saldos de conta e poupança" }).check();
  await page.getByRole("button", { name: "Autorizar", exact: true }).click();

  const answer = await callbackParams(page);
  expect(answer.get("state")).toBe(granted.state);
  const token = await exchangeCode(server, granted, answer.get("code") ?? "");
  const summary = await readSummary(server, token);
  expect(summary.status()).toBe(200);
  const body = (await summary.json()) as {
    accepted: string[];
    summary: {
      positions: { kind: string; name: string | null; institution: string | null }[];
      incomes: unknown[];
    };
  };
  expect(body.accepted).toEqual(["arca.balances"]);
  expect(body.summary.incomes).toEqual([]);
  expect(body.summary.positions.length).toBeGreaterThan(0);
  for (const position of body.summary.positions) {
    expect(position).toMatchObject({ kind: "cash", name: null, institution: null });
  }

  const refused = newAttempt();
  await page.goto(refused.authorizePath);
  await page.getByRole("button", { name: "Não autorizar" }).click();
  const refusal = await callbackParams(page);
  expect(refusal.get("error")).toBe("access_denied");
  expect(refusal.get("state")).toBe(refused.state);

  await page.goto("/configuracoes/privacidade");
  await expect(page.getByText("Saldos de conta e poupança", { exact: true })).toBeVisible();
  await expect(page.getByText("Vale até")).toBeVisible();
  await page.getByRole("button", { name: "Desconectar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Desconectar" }).click();
  await expect(page.getByText("Arca desconectado.")).toBeVisible();

  expect((await readSummary(server, token)).status()).toBe(401);
  await server.dispose();
});

test("a signed-out person signs in and the consent continues", async ({
  page,
  request,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("baseURL is not configured for this Playwright project");
  }
  test.setTimeout(180_000);
  const member = {
    name: "Arca Signed Out",
    email: uniqueEmail("arca-signed-out"),
    password: "correct-horse-battery-staple",
  };
  await signUpVerifyAndSignIn(page, request, baseURL, member);
  await page.context().clearCookies();
  await interceptCallback(page);

  const attempt = newAttempt();
  await page.goto(attempt.authorizePath);
  await expect(page).toHaveURL(/\/entrar\?/);
  await signInWithPassword(page, member, /\/autorizar\?/, page.url());

  await page.getByRole("checkbox", { name: "Investimentos" }).check();
  await page.getByRole("button", { name: "Autorizar", exact: true }).click();
  const answer = await callbackParams(page);
  expect(answer.get("state")).toBe(attempt.state);
  expect(answer.get("code")).toBeTruthy();
});
