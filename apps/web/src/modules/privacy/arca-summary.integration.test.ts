import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { arcaSummarySchema, type ArcaSummary } from "@feudo/core";

import { financialDataAccess } from "@/modules/audit/schema";
import type { HouseholdSession } from "@/modules/households";
import { householdSettings } from "@/modules/households/schema";
import { bankAccount } from "@/modules/sync/schema";
import {
  seedAccount,
  seedSyncedConnection,
  seedTransaction,
} from "@/modules/sync/test/seed-synced-connection";
import {
  joinHousehold,
  seedHousehold,
  seedUser,
  type SeededUser,
} from "@/modules/sync/test/with-two-users";
import type { Database } from "@/platform/db/client";
import { withTestDb } from "@/platform/db/test/harness";

import { buildArcaSummaryDocument } from "./arca-summary";
import { ARCA_SUMMARY_RATE_LIMIT, handleArcaSummaryRequest } from "./arca-summary-request";

const NOW = new Date("2026-12-10T12:00:00.000Z");

function credit(id: string, account: string, date: string, amountCentavos: number) {
  return seedTransaction({
    providerTransactionId: id,
    providerAccountId: account,
    date,
    amountCentavos,
    type: "credit",
    description: `SALARIO ${id}`,
    providerCategory: "Salary",
  });
}

async function seedCasa(db: Database, analysisStart: string | null = null) {
  const casa = await seedHousehold(db, "Casa");
  const praia = await seedHousehold(db, "Praia");
  const ana = await seedUser(db, "Ana", casa);
  const bia = await seedUser(db, "Bia", praia);
  await joinHousehold(db, ana.id, praia);
  await joinHousehold(db, bia.id, casa);
  await db.insert(householdSettings).values({
    householdId: casa,
    timeZone: "America/Sao_Paulo",
    reserveMultiple: 6,
    analysisStart,
  });

  const anaConnection = await seedSyncedConnection(db, ana, {
    household: { householdId: casa },
    itemId: "item-ana",
    institutionName: "Banco Exemplo",
    syncedAt: NOW,
    accounts: [
      seedAccount({
        providerAccountId: "ana-checking",
        name: "Conta da Ana",
        balanceCentavos: 1_000_00,
        holderDocumentHash: "hash-ana",
      }),
      seedAccount({
        providerAccountId: "ana-investment",
        type: "investment",
        productType: "CDB",
        name: "CDB da Ana",
        balanceCentavos: 5_000_00,
      }),
      seedAccount({ providerAccountId: "ana-card", type: "credit_card", name: "Cartão da Ana" }),
      seedAccount({ providerAccountId: "ana-closed", name: "Conta encerrada" }),
      seedAccount({
        providerAccountId: "ana-overdrawn",
        name: "Conta negativa",
        balanceCentavos: -1_00,
      }),
    ],
    transactions: [
      credit("ana-oct", "ana-checking", "2026-10-05", 4_000_00),
      credit("ana-nov", "ana-checking", "2026-11-05", 6_000_00),
      credit("ana-closed-nov", "ana-closed", "2026-11-08", 200_00),
      {
        ...credit("from-bia", "ana-checking", "2026-11-12", 700_00),
        counterpartType: "cpf",
        counterpartDocumentHash: "hash-bia",
      },
    ],
  });
  await db
    .update(bankAccount)
    .set({ closedAt: NOW, balanceCentavos: 0 })
    .where(eq(bankAccount.id, anaConnection.accountIdsByProvider.get("ana-closed") ?? ""));

  await seedSyncedConnection(db, ana, {
    household: { householdId: praia },
    itemId: "item-ana-praia",
    accounts: [seedAccount({ providerAccountId: "ana-praia", name: "Conta da praia" })],
    transactions: [credit("ana-praia-nov", "ana-praia", "2026-11-03", 11_111_00)],
  });

  await seedSyncedConnection(db, bia, {
    household: { householdId: casa },
    itemId: "item-bia",
    accounts: [
      seedAccount({
        providerAccountId: "bia-checking",
        name: "Conta da Bia",
        holderDocumentHash: "hash-bia",
      }),
    ],
    transactions: [
      credit("bia-nov", "bia-checking", "2026-11-04", 22_222_00),
      {
        ...seedTransaction({
          providerTransactionId: "to-ana",
          providerAccountId: "bia-checking",
          date: "2026-11-12",
          amountCentavos: -700_00,
          type: "debit",
          description: "PIX PARA ANA",
        }),
        counterpartType: "cpf",
        counterpartDocumentHash: "hash-ana",
      },
    ],
  });

  const session = (user: SeededUser, householdId: string): HouseholdSession => ({
    ...user.session,
    householdId,
  });
  return { casa, praia, ana, bia, anaConnection, session };
}

const names = (document: ArcaSummary) => document.positions.map((position) => position.name);

describe("Arca summary (integration)", () => {
  it("isolation: holds only the person's own accounts in the active household", async () => {
    await withTestDb(async (db) => {
      const { casa, praia, ana, bia, anaConnection, session } = await seedCasa(db);

      const anaCasa = await buildArcaSummaryDocument(session(ana, casa), NOW);
      expect(arcaSummarySchema.parse(anaCasa)).toEqual(anaCasa);
      expect(names(anaCasa)).toEqual(["CDB da Ana", "Conta da Ana"]);
      expect(anaCasa.positions[1]).toEqual({
        reference: anaConnection.accountIdsByProvider.get("ana-checking"),
        kind: "cash",
        productType: null,
        institution: "Banco Exemplo",
        name: "Conta da Ana",
        balanceMinor: 1_000_00,
        currency: "BRL",
        readOn: "2026-12-10",
        joint: false,
      });

      expect(names(await buildArcaSummaryDocument(session(ana, praia), NOW))).toEqual([
        "Conta da praia",
      ]);
      const biaCasa = await buildArcaSummaryDocument(session(bia, casa), NOW);
      expect(names(biaCasa)).toEqual(["Conta da Bia"]);
      expect(biaCasa.incomes.map((entry) => entry.monthlyAverageMinor)).toEqual([22_222_00]);
      expect(await buildArcaSummaryDocument(session(bia, praia), NOW)).toMatchObject({
        positions: [],
        incomes: [],
      });
    });
  });

  it("averages own income, closed accounts included, without the partner's transfer", async () => {
    await withTestDb(async (db) => {
      const { casa, ana, session } = await seedCasa(db);

      const document = await buildArcaSummaryDocument(session(ana, casa), NOW);

      expect(document.incomes).toEqual([
        {
          category: "income.salary",
          monthlyAverageMinor: 5_100_00,
          currency: "BRL",
          months: ["2026-10", "2026-11"],
        },
      ]);
    });
  });

  it("respects the household's analysis start", async () => {
    await withTestDb(async (db) => {
      const { casa, ana, session } = await seedCasa(db, "2026-10-02");

      const document = await buildArcaSummaryDocument(session(ana, casa), NOW);

      expect(document.incomes).toEqual([
        {
          category: "income.salary",
          monthlyAverageMinor: 6_200_00,
          currency: "BRL",
          months: ["2026-11"],
        },
      ]);
    });
  });

  it("holds no transaction, description, document hash, e-mail or other member's account", async () => {
    await withTestDb(async (db) => {
      const { casa, ana, session } = await seedCasa(db);

      const text = JSON.stringify(await buildArcaSummaryDocument(session(ana, casa), NOW));

      for (const secret of [
        "SALARIO",
        "PIX",
        "ana-oct",
        "hash-ana",
        "hash-bia",
        "@example.com",
        ana.id,
        casa,
        "item-ana",
        "Conta da Bia",
        "Conta da praia",
        "2222200",
        "1111100",
      ]) {
        expect(text).not.toContain(secret);
      }
    });
  });

  it("allows 10 downloads a day, recording one access without amounts for each", async () => {
    await withTestDb(async (db) => {
      const { casa, ana, session } = await seedCasa(db);
      const download = () =>
        handleArcaSummaryRequest(
          new Request("https://feudo.test/api/export/arca", { method: "POST" }),
          { getSession: () => Promise.resolve(session(ana, casa)) },
        );

      for (let attempt = 0; attempt < ARCA_SUMMARY_RATE_LIMIT; attempt += 1) {
        expect((await download()).status).toBe(200);
      }
      const refused = await download();

      expect(refused.status).toBe(303);
      expect(refused.headers.get("Location")).toBe(
        "https://feudo.test/configuracoes/privacidade?resumo=limite",
      );
      const rows = await db
        .select()
        .from(financialDataAccess)
        .where(eq(financialDataAccess.userId, ana.id));
      expect(rows).toHaveLength(ARCA_SUMMARY_RATE_LIMIT);
      expect(new Set(rows.map((row) => `${row.householdId} ${row.kind}`))).toEqual(
        new Set([`${casa} arca_summary`]),
      );
      expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
        "accessedAt",
        "householdId",
        "id",
        "kind",
        "userId",
      ]);
    });
  });
});
