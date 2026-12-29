import { describe, expect, it, vi } from "vitest";

const recordFinancialDataAccessMock = vi.hoisted(() => vi.fn());
const listSucceededMock = vi.hoisted(() => vi.fn());
const isAnalysisEnabledMock = vi.hoisted(() => vi.fn());

const latestSucceededMock = vi.hoisted(() => vi.fn());
const getBankChoiceContextMock = vi.hoisted(() => vi.fn());
const latestSucceededWithChoiceMock = vi.hoisted(() => vi.fn());
const findSucceededMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/banking-intel", () => ({
  bankHref: (id: string) => `/bancos/${id}`,
  getBankChoiceContext: getBankChoiceContextMock,
}));
vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: recordFinancialDataAccessMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: () => Promise.resolve(undefined),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./service", () => ({
  isAnalysisEnabled: isAnalysisEnabledMock,
  ON_DEMAND_ANALYSES_PER_DAY: 3,
  RUNNING_STALE_MS: 600_000,
}));
vi.mock("./repository", () => ({
  createAnalysisRepository: () => ({
    findSucceeded: findSucceededMock,
    listSucceeded: listSucceededMock,
    latestSucceeded: latestSucceededMock,
    latestSucceededWithChoice: latestSucceededWithChoiceMock,
    countOnDemandOn: () => Promise.resolve(0),
    hasRunningSince: () => Promise.resolve(false),
  }),
}));

import { getAnalysesPageProps } from "./page-props";
import { FIXTURE_CHOICE_INPUT, FIXTURE_CHOICE_OUTPUT } from "./test/fixtures";

const SESSION = {
  userId: "user-1",
  householdId: "household-1",
  name: "Ana",
  email: "ana@example.com",
  theme: "caderno" as const,
  layout: "sidebar",
  termsVersion: "test",
};

function resetAll() {
  isAnalysisEnabledMock.mockReset().mockReturnValue(true);
  recordFinancialDataAccessMock.mockReset().mockResolvedValue(undefined);
  listSucceededMock.mockReset().mockResolvedValue([]);
  latestSucceededMock.mockReset().mockResolvedValue(null);
  findSucceededMock.mockReset().mockResolvedValue(null);
  getBankChoiceContextMock.mockReset();
  latestSucceededWithChoiceMock.mockReset().mockResolvedValue(null);
}

const CHOSEN = {
  id: "reading-1",
  kind: "on_demand",
  period: "2026-09",
  promptVersion: "analyst-v3",
  model: "claude-sonnet-5-5",
  input: FIXTURE_CHOICE_INPUT,
  output: FIXTURE_CHOICE_OUTPUT,
  completedAt: new Date("2026-10-02T12:00:00.000Z"),
};

describe("getAnalysesPageProps on a bank that stopped being an option", () => {
  it.each([
    ["marks it", [], true],
    ["leaves it alone while it still is one", FIXTURE_CHOICE_INPUT.bankOptions, false],
  ])("%s", async (_, options, dropped) => {
    resetAll();
    latestSucceededMock.mockResolvedValue(CHOSEN);
    latestSucceededWithChoiceMock.mockResolvedValue(CHOSEN);
    getBankChoiceContextMock.mockResolvedValue({ options });

    const props = await getAnalysesPageProps(SESSION, undefined);

    expect(props?.reading?.bankDropped).toBe(dropped);
  });

  it("marks the reading Nosso banco still relies on, past a newer one with no choice", async () => {
    resetAll();
    const older = { ...CHOSEN, id: "00000000-0000-4000-8000-000000000001" };
    const newer = { ...CHOSEN, id: "00000000-0000-4000-8000-000000000002" };
    findSucceededMock.mockResolvedValue(older);
    latestSucceededWithChoiceMock.mockResolvedValue(older);
    listSucceededMock.mockResolvedValue([newer, older]);
    getBankChoiceContextMock.mockResolvedValue({ options: [] });

    const props = await getAnalysesPageProps(SESSION, older.id);

    expect(props?.reading?.bankDropped).toBe(true);
  });

  it("still shows the stored reading when the bank check fails", async () => {
    resetAll();
    latestSucceededMock.mockResolvedValue(CHOSEN);
    latestSucceededWithChoiceMock.mockResolvedValue(CHOSEN);
    getBankChoiceContextMock.mockRejectedValue(new Error("comparison unavailable"));

    const props = await getAnalysesPageProps(SESSION, undefined);

    expect(props?.reading).toMatchObject({ id: CHOSEN.id, bankDropped: false });
  });
});

// ADR-0008: Análises shows the household's figures, so viewing it is logged
// as an access, after the read it witnesses.
describe("getAnalysesPageProps recording order (unit)", () => {
  it("never records access when the read fails, and the read's own error propagates", async () => {
    resetAll();
    listSucceededMock.mockRejectedValue(new Error("read failed"));

    await expect(getAnalysesPageProps(SESSION, undefined)).rejects.toThrow("read failed");

    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });

  it("records access only after the read has already resolved", async () => {
    resetAll();
    const order: string[] = [];
    listSucceededMock.mockImplementation(() => {
      order.push("read");
      return Promise.resolve([]);
    });
    recordFinancialDataAccessMock.mockImplementation(() => {
      order.push("record");
    });

    await getAnalysesPageProps(SESSION, undefined);

    expect(order).toEqual(["read", "record"]);
    expect(recordFinancialDataAccessMock).toHaveBeenCalledWith(SESSION, "analyses");
  });

  it("records nothing while the analyst is off", async () => {
    resetAll();
    isAnalysisEnabledMock.mockReturnValue(false);

    expect(await getAnalysesPageProps(SESSION, undefined)).toBeNull();
    expect(recordFinancialDataAccessMock).not.toHaveBeenCalled();
  });
});
