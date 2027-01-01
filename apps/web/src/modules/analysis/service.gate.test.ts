import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owners: vi.fn(),
  ledgerFacts: vi.fn(),
  reserve: vi.fn(),
  choice: vi.fn(),
  reserveOnDemand: vi.fn(),
  startMonthly: vi.fn(),
  households: vi.fn(),
  complete: vi.fn(),
  resolveModel: vi.fn(),
}));

vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/sync", () => ({ listAccountOwners: mocks.owners }));
vi.mock("@/modules/ledger", () => ({
  getLedgerAnalysisFacts: mocks.ledgerFacts,
  readCalculationStarts: () => Promise.resolve(householdStarts()),
}));
vi.mock("@/modules/reserve", () => ({ getReserveAnalysisFacts: mocks.reserve }));
vi.mock("@/modules/banking-intel", () => ({ getBankChoiceContext: mocks.choice }));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  getHouseholdSettings: () => Promise.resolve(null),
}));
vi.mock("./ai-settings", () => ({
  getAiSettings: () => Promise.resolve({ monthlyFamily: "opus", onDemandFamily: "sonnet" }),
  decryptHouseholdApiKey: () => null,
  householdHasUsableKey: () => true,
}));
vi.mock("./repository", () => ({
  createAnalysisRepository: () => ({
    hasRunningSince: () => Promise.resolve(false),
    countOnDemandOn: () => Promise.resolve(0),
    countAccountFailuresSince: () => Promise.resolve(0),
    reserveOnDemand: mocks.reserveOnDemand,
    startMonthly: mocks.startMonthly,
  }),
  listHouseholdsWithAccounts: mocks.households,
}));

import { TERMS_VERSION } from "@/modules/auth";
import { householdStarts } from "@/modules/ledger/test/household-starts";

import type { AiClient } from "./ai-client";
import { CURRENT_ANALYST_PROMPT } from "./prompts";
import { requestOnDemandAnalysis, runMonthlyAnalysis, type AnalysisDeps } from "./service";

const client: AiClient = {
  resolveModel: mocks.resolveModel,
  complete: mocks.complete,
  suggestCategories: () => Promise.reject(new Error("not used")),
};

const deps: AnalysisDeps = {
  provider: { verifyKey: () => Promise.resolve({ status: "ok" }), clientFor: () => client },
  encryptionKey: null,
  prompt: CURRENT_ANALYST_PROMPT,
  notifier: { notifyHousehold: () => Promise.resolve() } as unknown as AnalysisDeps["notifier"],
};

const SESSION = { userId: "user-1", householdId: "household-1" } as Parameters<
  typeof requestOnDemandAnalysis
>[0];
const DB = {} as Parameters<typeof requestOnDemandAnalysis>[1];

const options = () => ({
  now: new Date("2026-10-13T12:00:00.000Z"),
  deadline: new Date(Date.now() + 10 * 60_000),
});

const owner = (name: string, termsVersion = TERMS_VERSION, deletionPending = false) => ({
  userId: name,
  name,
  termsVersion,
  deletionPending,
});

const FACT = { key: "ledger.month", label: "Mês analisado", value: "setembro de 2026" };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.owners.mockResolvedValue([owner("Ana")]);
  mocks.ledgerFacts.mockResolvedValue([FACT]);
  mocks.reserve.mockResolvedValue([]);
  mocks.choice.mockResolvedValue({ facts: [], options: [], banksInUse: [] });
  mocks.resolveModel.mockResolvedValue("claude-sonnet-5-5");
  mocks.households.mockResolvedValue([{ householdId: "household-1" }]);
});

describe("a reading waits for every account owner to accept the current terms", () => {
  beforeEach(() => {
    mocks.owners.mockResolvedValue([owner("Ana"), owner("Bia", "2026-12-29")]);
  });

  it("names who is missing on demand, before the model or the quota", async () => {
    const outcome = await requestOnDemandAnalysis(SESSION, DB, deps, options());

    expect(outcome).toEqual({ status: "awaiting_terms", names: ["Bia"] });
    expect(mocks.resolveModel).not.toHaveBeenCalled();
    expect(mocks.reserveOnDemand).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.owners).toHaveBeenCalledWith({ householdId: "household-1" }, DB);
  });

  it("holds for an owner whose only account is closed, as the lookup returns them", async () => {
    mocks.owners.mockResolvedValue([owner("Caio", "2026-12-29")]);

    expect(await requestOnDemandAnalysis(SESSION, DB, deps, options())).toEqual({
      status: "awaiting_terms",
      names: ["Caio"],
    });
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("waits for a pending deletion instead of asking that owner to accept", async () => {
    mocks.owners.mockResolvedValue([owner("Bia", "2026-12-29"), owner("Caio", "2026-12-29", true)]);

    expect(await requestOnDemandAnalysis(SESSION, DB, deps, options())).toEqual({
      status: "awaiting_deletion",
      names: ["Caio"],
    });
  });

  it("skips the monthly reading without counting a failure", async () => {
    const result = await runMonthlyAnalysis(DB, deps, options());

    expect(result).toMatchObject({ ok: true, skipped: 1, failed: 0 });
    expect(mocks.startMonthly).not.toHaveBeenCalled();
    expect(mocks.resolveModel).not.toHaveBeenCalled();
  });
});

describe("an input that breaks the contract", () => {
  const SECRET = "R$ 123,00 ".repeat(100);

  beforeEach(() => {
    mocks.reserve.mockResolvedValue([{ key: "reserve.target", label: "Meta", value: SECRET }]);
  });

  it("is a typed outcome on demand, logged with the fact key and code but no value", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const outcome = await requestOnDemandAnalysis(SESSION, DB, deps, options());

    expect(outcome).toEqual({ status: "invalid_input" });
    expect(warn.mock.calls).toEqual([
      [
        "analysis: input broke the contract for household household-1: facts.1.value reserve.target too_big",
      ],
    ]);
    expect(mocks.reserveOnDemand).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("counts the household as failed and the monthly run goes on", async () => {
    mocks.households.mockResolvedValue([
      { householdId: "household-1" },
      { householdId: "household-2" },
    ]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await runMonthlyAnalysis(DB, deps, options());

    expect(result).toMatchObject({ ok: false, failed: 2, unreached: 0 });
    expect(mocks.startMonthly).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
