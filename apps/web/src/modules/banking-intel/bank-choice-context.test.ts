import {
  analysisFactSchema,
  DEFAULT_COMPARISON_SETTINGS,
  DEFAULT_WEIGHT_LEVELS,
} from "@feudo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settingsMock = vi.hoisted(() => vi.fn());
const institutionsMock = vi.hoisted(() => vi.fn());
const overridesMock = vi.hoisted(() => vi.fn());
const accountTypeOverridesMock = vi.hoisted(() => vi.fn());
const balancesMock = vi.hoisted(() => vi.fn());
const averagesMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/ledger", () => ({ getHouseholdAverages: averagesMock }));
vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  getHouseholdSettings: settingsMock,
}));
vi.mock("./service", () => ({
  getHouseholdCriteriaWeights: () =>
    Promise.resolve({
      levels: DEFAULT_WEIGHT_LEVELS,
      options: DEFAULT_COMPARISON_SETTINGS,
      isCustom: false,
    }),
  getHouseholdInstitutions: institutionsMock,
  getHouseholdOverrides: overridesMock,
  getHouseholdAccountTypeOverrides: accountTypeOverridesMock,
  getHouseholdBalances: balancesMock,
}));

import { getBankChoiceContext } from "./bank-choice-context";
import { BANK_PROFILES } from "./bank-profiles";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const SCOPE = { householdId: "household-1" };
const MONTHS = ["2026-10", "2026-11"];

function figures(centavos: number) {
  averagesMock.mockResolvedValue({
    income: { averageCentavos: centavos, monthsUsed: MONTHS },
    cardSpend: { averageCentavos: centavos, monthsUsed: MONTHS },
  });
  balancesMock.mockResolvedValue({
    savings: { totalCentavos: centavos, accountCount: 99, byInstitution: new Map() },
    checkingCentavos: centavos,
  });
}

function jointOverride(institutionId: string) {
  return {
    institutionId,
    accountType: "joint" as const,
    offered: true,
    note: "Nota livre da casa.",
    sourceUrl: null,
    baseReviewedAt: "2026-12-01",
    updatedAt: NOW,
  };
}

function plain(text: string | undefined): string {
  return (text ?? "").replaceAll("\u00a0", " ");
}

async function context() {
  const result = await getBankChoiceContext(SCOPE, NOW);
  const value = (key: string) => plain(result.facts.find((fact) => fact.key === key)?.value);
  return { result, value, keys: result.facts.map((fact) => fact.key) };
}

beforeEach(() => {
  settingsMock.mockReset().mockResolvedValue(null);
  overridesMock.mockReset().mockResolvedValue([]);
  accountTypeOverridesMock.mockReset().mockResolvedValue([]);
  institutionsMock.mockReset().mockResolvedValue({
    hasAccounts: true,
    institutionIds: ["itau", "nubank"],
    unrecognizedLabels: ["Conta da Fulana"],
  });
  figures(5_000_00);
});

describe("getBankChoiceContext", () => {
  it("offers every reviewed bank with a joint account, in score order, banks in use included", async () => {
    const { result } = await context();

    const joint = BANK_PROFILES.filter((profile) => profile.accountTypes.joint.status === "offered")
      .map((profile) => profile.institutionId)
      .sort();
    expect(result.options.map((option) => option.id).sort()).toEqual(joint);
    expect(result.options).toContainEqual({ id: "itau", name: "Itaú" });
    expect(result.banksInUse.map((bank) => bank.id).sort()).toEqual(["itau", "nubank"]);
  });

  it("states seven facts per option and compares only the banks in use that cannot be chosen", async () => {
    const { result, keys, value } = await context();

    for (const option of result.options) {
      const prefix = `banks.option.${option.id.replaceAll("-", "_")}.`;
      expect(
        keys.filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)),
      ).toEqual(["score", "criteria", "joint", "card", "card_cost", "waivers", "package"]);
    }
    expect(keys.filter((key) => key.startsWith("banks.current."))).toEqual([
      "banks.current.nubank",
    ]);
    expect(value("banks.option.itau.score")).toMatch(
      /^nota \d+ de 100 · posição \d+º entre 13 bancos avaliados · a casa já usa$/,
    );
    expect(value("banks.current.nubank")).toContain("Tarifas");
    expect(keys.filter((key) => key.startsWith("banks.candidate"))).toEqual([]);
    expect(keys).toContain("banks.weights");
    expect(keys).toContain("banks.unmet_requirements");
  });

  it("states the household profile with the months averaged", async () => {
    const { value } = await context();

    expect(value("profile.average_income")).toBe(
      "R$ 5.000,00 (média de outubro a novembro de 2026)",
    );
    expect(value("profile.average_card_spend")).toBe(
      "R$ 5.000,00 (média de outubro a novembro de 2026)",
    );
    expect(value("profile.saved")).toBe("R$ 5.000,00 em 99 contas");
    expect(value("profile.checking")).toBe("R$ 5.000,00");
  });

  it("says there is no complete month instead of an average, and that the card cost is unknown", async () => {
    averagesMock.mockResolvedValue({ income: null, cardSpend: null });

    const { value, result } = await context();

    expect(value("profile.average_income")).toContain("ainda não há mês completo");
    expect(value("profile.average_card_spend")).toContain("ainda não há mês completo");
    expect(value("banks.option.itau.card_cost")).toContain("não dá para saber");
    expect(result.profileTiles.map((tile) => tile.value === "—")).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("uses the household's correction of a joint account without the reference text or the note", async () => {
    accountTypeOverridesMock.mockResolvedValue([jointOverride("nubank"), jointOverride("itau")]);

    const { value, keys } = await context();

    expect(value("banks.option.itau.joint")).toBe(
      "Correção da própria casa: o banco tem conta conjunta",
    );
    expect(value("banks.option.nubank.card_cost")).not.toBe("");
    expect(value("banks.household_corrections")).toContain("Itaú");
    expect(keys).not.toContain("banks.current.nubank");
  });

  it("keeps what a member typed out of the facts and hands it to the screen", async () => {
    accountTypeOverridesMock.mockResolvedValue([jointOverride("itau")]);

    const { result } = await context();

    expect(JSON.stringify(result.facts)).not.toContain("Fulana");
    expect(JSON.stringify(result.facts)).not.toContain("Nota livre");
    expect(result.unrecognizedNotice).toContain("Conta da Fulana");
  });

  it("gives the screen four tiles and the deterministic headline", async () => {
    const { result } = await context();

    expect(result.profileTiles.map((tile) => tile.label)).toEqual([
      "Renda média",
      "Gasto médio no cartão",
      "Guardado e investido",
      "Em conta corrente",
    ]);
    expect(result.headline).toContain("conta conjunta");
    expect(result.hasAccounts).toBe(true);
  });

  it.each([0, 1, 99_999_999_999_99])(
    "keeps every fact within the contract's limits for every shipped bank with %i centavos",
    async (centavos) => {
      figures(centavos);
      accountTypeOverridesMock.mockResolvedValue(
        BANK_PROFILES.filter((profile) => profile.accountTypes.joint.status !== "offered").map(
          (profile) => jointOverride(profile.institutionId),
        ),
      );

      const everyBank = await context();
      accountTypeOverridesMock.mockResolvedValue([]);
      const shipped = await context();

      expect(everyBank.result.options).toHaveLength(BANK_PROFILES.length);
      for (const fact of [...everyBank.result.facts, ...shipped.result.facts]) {
        expect(analysisFactSchema.safeParse(fact).error, fact.key).toBeUndefined();
      }
      expect(everyBank.result.facts.length).toBeLessThan(200);
      expect(new Set(everyBank.keys).size).toBe(everyBank.keys.length);
    },
  );
});
