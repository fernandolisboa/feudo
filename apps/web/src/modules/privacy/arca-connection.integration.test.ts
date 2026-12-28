import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { arcaSummarySchema, lastClosedMonth } from "@feudo/core";
import { z } from "zod";

import { financialDataAccess } from "@/modules/audit/schema";
import { getAuth } from "@/modules/auth";
import { member, oauthAccessToken, oauthConsent, organization, user } from "@/modules/auth/schema";
import { signUpVerifiedUser } from "@/modules/auth/test/sign-up-verified-user";
import {
  activeHouseholdOf,
  AUTH_ORIGIN,
  connectApp,
  createHousehold,
  joinHousehold,
  userIdOf,
} from "@/modules/auth/test/connect-app";
import { TERMS_VERSION } from "@/modules/auth/test";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import type { SeededUser } from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";

import { ARCA_CONNECTION_READ_LIMIT, handleArcaConnectionRequest } from "./arca-connection-request";
import { getArcaConnectionView } from "./page-props";

process.env.BETTER_AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.BETTER_AUTH_URL ??= AUTH_ORIGIN;
process.env.EMAIL_PROVIDER = "fake";

beforeEach(() => {
  process.env.REGISTRATION_MODE = "open";
});

const DAY_SECONDS = 24 * 60 * 60;

type Person = { headers: Headers; userId: string; householdId: string; seeded: SeededUser };

async function signedIn(db: Database, name: string): Promise<Person> {
  const email = `${name.toLowerCase()}@example.com`;
  const headers = await signUpVerifiedUser(db, { name, email, password: "correct-horse" });
  const householdId = await createHousehold(headers, `Casa ${name}`);
  const userId = await userIdOf(headers);
  const session = {
    userId,
    name,
    email,
    householdId,
    theme: "caderno",
    layout: "sidebar",
    termsVersion: TERMS_VERSION,
  } as const;
  return { headers, userId, householdId, seeded: { id: userId, scope: { userId }, session } };
}

async function seedMoney(
  db: Database,
  owner: Person,
  householdId: string,
  tag: string,
  salaryCentavos: number,
): Promise<void> {
  const month = lastClosedMonth(new Date(), "America/Sao_Paulo");
  await seedSyncedConnection(db, owner.seeded, {
    household: { householdId },
    itemId: `item-${tag}`,
    institutionName: `Banco ${tag}`,
    accounts: [
      seedAccount({ providerAccountId: `${tag}-checking`, name: `Conta ${tag}` }),
      seedAccount({
        providerAccountId: `${tag}-investment`,
        type: "investment",
        productType: "CDB",
        name: `CDB ${tag}`,
      }),
    ],
    transactions: [
      seedTransaction({
        providerTransactionId: `${tag}-salary`,
        providerAccountId: `${tag}-checking`,
        date: `${month}-05`,
        amountCentavos: salaryCentavos,
        type: "credit",
        description: `SALARIO ${tag}`,
        providerCategory: "Salary",
      }),
    ],
  });
}

async function connectedAna(db: Database, scope?: string) {
  const ana = await signedIn(db, "Ana");
  await seedMoney(db, ana, ana.householdId, "ana", 5_000_00);
  const tokens = await connectApp(ana.headers, scope);
  return { ana, tokens };
}

function read(accessToken: string): Promise<Response> {
  return handleArcaConnectionRequest(
    new Request("https://feudo.test/api/arca/summary", {
      headers: { authorization: `Bearer ${accessToken}` },
    }),
  );
}

const bodySchema = z.strictObject({ accepted: z.array(z.string()), summary: arcaSummarySchema });

async function readSummary(accessToken: string): Promise<z.infer<typeof bodySchema>> {
  const response = await read(accessToken);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.get("Content-Type")).toContain("application/json");
  return bodySchema.parse(await response.json());
}

async function expectUnauthorized(accessToken: string): Promise<void> {
  const response = await read(accessToken);
  expect(response.status).toBe(401);
  expect(await response.text()).toBe('{"error":"unauthorized"}');
  expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
}

function accessRows(db: Database) {
  return db
    .select({
      kind: financialDataAccess.kind,
      userId: financialDataAccess.userId,
      householdId: financialDataAccess.householdId,
    })
    .from(financialDataAccess)
    .where(eq(financialDataAccess.kind, "arca_connection"));
}

describe("the Arca connection view (integration)", () => {
  it("shows the household, what may be read, the dates and the connection's own last read", async () => {
    await withTestDb(async (db) => {
      const { ana } = await connectedAna(db, "arca.income arca.balances offline_access");
      // 01:30 UTC is still the previous day in São Paulo.
      const connectedAt = new Date();
      connectedAt.setUTCDate(connectedAt.getUTCDate() - 3);
      connectedAt.setUTCHours(1, 30, 0, 0);
      const at = (days: number) => new Date(connectedAt.getTime() + days * DAY_SECONDS * 1000);
      await db.update(oauthConsent).set({ createdAt: connectedAt });
      expect(await getArcaConnectionView(ana.seeded.session)).toMatchObject({ lastRead: null });
      await db.insert(financialDataAccess).values(
        (
          [
            ["arca_connection", at(1)],
            ["arca_summary", at(2)],
          ] as const
        ).map(([kind, accessedAt]) => ({
          householdId: ana.householdId,
          userId: ana.userId,
          kind,
          accessedAt,
        })),
      );
      const localDay = (date: Date) =>
        new Date(date.getTime() - 3 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10)
          .split("-")
          .reverse()
          .join("/");

      const view = await getArcaConnectionView(ana.seeded.session);

      expect(view).toEqual({
        appName: "Arca",
        householdName: "Casa Ana",
        scopeLabels: ["Renda média mensal", "Saldos de conta e poupança"],
        connectedOn: localDay(connectedAt),
        validUntil: localDay(at(365)),
        lastRead: `${localDay(at(1))}, 22:30`,
      });
    });
  });
});

describe("GET /api/arca/summary (integration)", () => {
  it.each([
    ["arca.balances", ["cash"], 0],
    ["arca.investments", ["investment"], 0],
    ["arca.income", [], 1],
    ["arca.balances arca.investments", ["cash", "investment"], 0],
    ["arca.balances arca.income", ["cash"], 1],
    ["arca.investments arca.income", ["investment"], 1],
  ])("answers only what %s covers, without names", async (scopes, kinds, incomes) => {
    await withTestDb(async (db) => {
      const { tokens } = await connectedAna(db, `${scopes} offline_access`);

      const { accepted, summary } = await readSummary(tokens.access_token);

      expect(accepted).toEqual(scopes.split(" "));
      expect(summary.positions.map((position) => position.kind).sort()).toEqual(kinds);
      expect(summary.incomes).toHaveLength(incomes);
      for (const position of summary.positions) {
        expect(position).toMatchObject({ institution: null, name: null });
      }
      expect(JSON.stringify(summary)).not.toMatch(/Banco ana|Conta ana|CDB ana/);
    });
  });

  it("sends the names with arca.names, and lists the accepted scopes in a fixed order", async () => {
    await withTestDb(async (db) => {
      const { tokens } = await connectedAna(
        db,
        "offline_access arca.names arca.income arca.investments arca.balances",
      );

      const { accepted, summary } = await readSummary(tokens.access_token);

      expect(accepted).toEqual(["arca.balances", "arca.investments", "arca.income", "arca.names"]);
      expect(summary.positions.map((position) => position.name)).toEqual(["CDB ana", "Conta ana"]);
      expect(summary.positions.map((position) => position.institution)).toEqual([
        "Banco ana",
        "Banco ana",
      ]);
      expect(summary.incomes.map((entry) => entry.monthlyAverageMinor)).toEqual([5_000_00]);
    });
  });

  it("isolation: never another member or household, and stays put when the active one changes", async () => {
    await withTestDb(async (db) => {
      const ana = await signedIn(db, "Ana");
      const bia = await signedIn(db, "Bia");
      const carol = await signedIn(db, "Carol");
      await joinHousehold(bia.headers, ana.householdId);
      await seedMoney(db, ana, ana.householdId, "ana", 5_000_00);
      await seedMoney(db, bia, ana.householdId, "bia", 7_000_00);
      await seedMoney(db, carol, carol.householdId, "carol", 9_000_00);
      const tokens = await connectApp(ana.headers);
      const praia = carol.householdId;
      await joinHousehold(ana.headers, praia);
      await seedMoney(db, ana, praia, "praia", 11_000_00);
      await getAuth().api.setActiveOrganization({
        headers: ana.headers,
        body: { organizationId: praia },
      });
      expect(await activeHouseholdOf(ana.headers)).toBe(praia);

      const { summary } = await readSummary(tokens.access_token);

      expect(summary.positions.map((position) => position.name)).toEqual(["CDB ana", "Conta ana"]);
      expect(summary.incomes.map((entry) => entry.monthlyAverageMinor)).toEqual([5_000_00]);
      expect(await accessRows(db)).toEqual([
        { kind: "arca_connection", userId: ana.userId, householdId: ana.householdId },
      ]);
    });
  });

  it("asks for the current terms with 403, and works again once accepted", async () => {
    await withTestDb(async (db) => {
      const { ana, tokens } = await connectedAna(db);
      const setTerms = (termsVersion: string) =>
        db.update(user).set({ termsVersion }).where(eq(user.id, ana.userId));
      await setTerms("2000-01-01");

      const refused = await read(tokens.access_token);

      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ error: "terms_required" });
      expect(refused.headers.get("Cache-Control")).toBe("no-store");
      expect(await accessRows(db)).toEqual([]);

      await setTerms(TERMS_VERSION);
      await readSummary(tokens.access_token);
    });
  });

  const past = new Date(Date.now() - 60_000);

  it.each<[string, (db: Database, ana: Person) => Promise<unknown>]>([
    ["expired", (db) => db.update(oauthAccessToken).set({ expiresAt: past })],
    ["revoked", (db) => db.update(oauthAccessToken).set({ revoked: past })],
    [
      "of someone who left the household",
      (db, ana) => db.delete(member).where(eq(member.userId, ana.userId)),
    ],
    [
      "of a user pending deletion",
      (db, ana) =>
        db.update(user).set({ deletionRequestedAt: past }).where(eq(user.id, ana.userId)),
    ],
    [
      "of a household pending deletion",
      (db, ana) =>
        db
          .update(organization)
          .set({ deletionRequestedAt: past })
          .where(eq(organization.id, ana.householdId)),
    ],
  ])("refuses a token %s with the same 401 and logs nothing", async (_name, end) => {
    await withTestDb(async (db) => {
      const { ana, tokens } = await connectedAna(db);
      await end(db, ana);

      await expectUnauthorized(tokens.access_token);

      expect(await accessRows(db)).toEqual([]);
    });
  });

  it("refuses an unknown token the same way", async () => {
    await withTestDb(async (db) => {
      await connectedAna(db);

      await expectUnauthorized("a".repeat(32));

      expect(await accessRows(db)).toEqual([]);
    });
  });

  it("limits each person to 24 reads a day, with Retry-After", async () => {
    await withTestDb(async (db) => {
      const { ana, tokens } = await connectedAna(db);
      const bia = await signedIn(db, "Bia");
      const biaTokens = await connectApp(bia.headers);
      await db.insert(financialDataAccess).values(
        Array.from({ length: ARCA_CONNECTION_READ_LIMIT - 1 }, () => ({
          householdId: ana.householdId,
          userId: ana.userId,
          kind: "arca_connection" as const,
        })),
      );
      expect(ARCA_CONNECTION_READ_LIMIT).toBe(24);
      await readSummary(tokens.access_token);

      const refused = await read(tokens.access_token);

      expect(refused.status).toBe(429);
      expect(await refused.json()).toEqual({ error: "rate_limited" });
      expect(refused.headers.get("Cache-Control")).toBe("no-store");
      const retryAfter = Number(refused.headers.get("Retry-After"));
      expect(Number.isInteger(retryAfter)).toBe(true);
      expect(retryAfter).toBeGreaterThan(DAY_SECONDS - 60);
      expect(retryAfter).toBeLessThanOrEqual(DAY_SECONDS);
      expect(await accessRows(db)).toHaveLength(ARCA_CONNECTION_READ_LIMIT);
      await readSummary(biaTokens.access_token);
    });
  });
});
