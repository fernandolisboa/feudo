import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculationStarts, type CalculationStarts } from "@feudo/core";

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  context: vi.fn(),
  enabled: vi.fn(),
  latest: vi.fn(),
  clock: vi.fn(),
  uncategorized: vi.fn(),
  members: vi.fn(),
}));

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: mocks.record }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/banking-intel", () => ({
  bankHref: (id: string) => `/bancos/${id}`,
  getBankChoiceContext: mocks.context,
}));
vi.mock("@/modules/households", () => ({
  DEFAULT_TIME_ZONE: "America/Sao_Paulo",
  getHouseholdSettings: () => Promise.resolve(undefined),
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("@/modules/ledger", () => ({ countUncategorizedTransactions: mocks.uncategorized }));
vi.mock("@/modules/sync", () => ({ listMembersWithoutAccounts: mocks.members }));
vi.mock("./service", () => ({
  isAnalysisEnabled: mocks.enabled,
  householdClock: mocks.clock,
  hasCompleteMonth: ({ starts }: { starts: CalculationStarts }) =>
    starts.householdStart === null || starts.householdStart < "2026-09-01",
  ON_DEMAND_ANALYSES_PER_DAY: 3,
  RUNNING_STALE_MS: 600_000,
}));
vi.mock("./repository", () => ({
  createAnalysisRepository: () => ({
    latestSucceededWithChoice: mocks.latest,
    countOnDemandOn: () => Promise.resolve(1),
    hasRunningSince: () => Promise.resolve(false),
  }),
}));

import { householdStarts } from "@/modules/ledger/test/household-starts";

import { getBankChoicePageProps, getBankChoicePendingProps } from "./bank-choice-props";
import { t } from "./strings";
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
const NOW = new Date("2026-10-13T12:00:00.000Z");
const TILE = { label: "Renda média", value: "R$ 1,00", meta: null };

function context(overrides: Record<string, unknown> = {}) {
  return {
    options: FIXTURE_CHOICE_INPUT.bankOptions,
    banksInUse: FIXTURE_CHOICE_INPUT.banksInUse,
    facts: FIXTURE_CHOICE_INPUT.facts,
    headline: "Manchete determinística",
    profileTiles: [TILE, TILE, TILE, TILE],
    hasAccounts: true,
    unrecognizedNotice: null,
    ...overrides,
  };
}

function storedRow(output: unknown = FIXTURE_CHOICE_OUTPUT) {
  return {
    id: "reading-1",
    kind: "on_demand",
    period: "2026-09",
    promptVersion: "analyst-v3",
    model: "claude-sonnet-5-5",
    input: FIXTURE_CHOICE_INPUT,
    output,
    completedAt: new Date("2026-10-02T12:00:00.000Z"),
  };
}

beforeEach(() => {
  mocks.record.mockReset().mockResolvedValue(undefined);
  mocks.context.mockReset().mockResolvedValue(context());
  mocks.enabled.mockReset().mockResolvedValue(true);
  mocks.latest.mockReset().mockResolvedValue(null);
  mocks.clock.mockReset().mockResolvedValue({
    localDay: "2026-10-13",
    analysedMonth: "2026-09",
    starts: householdStarts(),
  });
});

const state = async () => (await getBankChoicePageProps(SESSION, NOW)).state;

describe("getBankChoicePageProps states, in order", () => {
  it("asks for a bank connection before anything else", async () => {
    mocks.context.mockResolvedValue(context({ hasAccounts: false, options: [] }));

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.state).toEqual({ status: "no_accounts" });
    expect(props.headline).toBe(t.choice.noAccounts);
  });

  it("says there is no eligible bank, under the deterministic headline", async () => {
    mocks.context.mockResolvedValue(context({ options: [] }));
    mocks.enabled.mockResolvedValue(false);

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.state).toEqual({ status: "no_option" });
    expect(props.headline).toBe("Manchete determinística");
  });

  it("works with the AI off, even when a choice is stored", async () => {
    mocks.enabled.mockResolvedValue(false);
    mocks.latest.mockResolvedValue(storedRow());

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.state).toEqual({ status: "analyst_off" });
    expect(props.headline).toBe("Manchete determinística");
    expect(props.profileTiles).toHaveLength(4);
  });

  it("says from which month an analysis is possible", async () => {
    mocks.clock.mockResolvedValue({
      localDay: "2026-10-13",
      analysedMonth: "2026-09",
      starts: householdStarts("2026-09-10"),
    });

    expect(await state()).toEqual({
      status: "too_little_data",
      fromMonthLabel: "outubro de 2026",
    });
  });

  it("shows the newest reading's choice with its headline, figures and no staleness", async () => {
    mocks.latest.mockResolvedValue(storedRow());

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.headline).toBe("Para a conta conjunta de vocês, o Itaú.");
    expect(props.state).toMatchObject({
      status: "ready",
      stale: [],
      choice: {
        bank: { name: "Itaú", href: "/bancos/itau" },
        runnerUp: { name: "Caixa", href: "/bancos/caixa", article: "a" },
      },
      quota: { limit: 3, remaining: 2, inProgress: false },
    });
    expect(
      props.state.status === "ready" && props.state.inputsUsed.map((input) => input.key),
    ).toEqual(FIXTURE_CHOICE_OUTPUT.bankChoice?.citedKeys);
  });

  it("marks the choice stale once the household connects another bank", async () => {
    mocks.latest.mockResolvedValue(storedRow());
    mocks.context.mockResolvedValue(
      context({
        banksInUse: [...(FIXTURE_CHOICE_INPUT.banksInUse ?? []), { id: "nubank", name: "Nubank" }],
      }),
    );

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.state).toMatchObject({ status: "ready", stale: [t.choice.stale.inUse] });
  });

  it("writes Caixa's headline with its article", async () => {
    const choice = FIXTURE_CHOICE_OUTPUT.bankChoice;
    mocks.latest.mockResolvedValue(
      storedRow({
        ...FIXTURE_CHOICE_OUTPUT,
        bankChoice: { ...choice, bank: "caixa", runnerUp: null },
      }),
    );

    const props = await getBankChoicePageProps(SESSION, NOW);

    expect(props.headline).toBe("Para a conta conjunta de vocês, a Caixa.");
  });

  it("marks the choice stale once a newer month has closed", async () => {
    mocks.latest.mockResolvedValue(storedRow());
    mocks.clock.mockResolvedValue({
      localDay: "2026-11-02",
      analysedMonth: "2026-10",
      starts: householdStarts(),
    });

    expect(await state()).toMatchObject({ status: "ready", stale: [t.choice.stale.month] });
  });

  it.each([
    ["2026-03-01", []],
    ["2026-04-15", [t.choice.stale.analysisStart]],
  ])("compares the reading's calculation start with %s", async (analysisStart, stale) => {
    const facts = [
      ...FIXTURE_CHOICE_INPUT.facts,
      { key: "profile.checking", label: "Conta corrente", value: "R$ 1,00" },
    ];
    const start = { key: "ledger.analysis_start", label: "Início", value: "01/03/2026" };
    mocks.context.mockResolvedValue(context({ facts }));
    mocks.latest.mockResolvedValue({
      ...storedRow(),
      input: { ...FIXTURE_CHOICE_INPUT, facts: [...facts, start] },
    });
    mocks.clock.mockResolvedValue({
      localDay: "2026-10-13",
      analysedMonth: "2026-09",
      starts: householdStarts(analysisStart),
    });

    expect(await state()).toMatchObject({ status: "ready", stale });
  });

  it.each([
    ["has no complete month yet", "2026-09-10", []],
    ["now sets the averages", "2026-08-10", [t.choice.stale.analysisStart]],
  ])("compares with the averages' date when a newcomer %s", async (_, ownStart, stale) => {
    const start = {
      key: "ledger.analysis_start",
      label: "Início",
      value: "as médias contam a partir de 01/03/2026",
    };
    const facts = [
      ...FIXTURE_CHOICE_INPUT.facts,
      { key: "profile.checking", label: "Conta corrente", value: "R$ 1,00" },
    ];
    mocks.latest.mockResolvedValue({
      ...storedRow(),
      input: { ...FIXTURE_CHOICE_INPUT, facts: [...facts, start] },
    });
    mocks.context.mockResolvedValue(context({ facts }));
    mocks.clock.mockResolvedValue({
      localDay: "2026-10-13",
      analysedMonth: "2026-09",
      starts: {
        ...calculationStarts({
          householdStart: "2026-03-01",
          ownStarts: new Map([["caio", ownStart]]),
          accounts: [
            { id: "ana-checking", peopleIds: ["ana"] },
            { id: "caio-checking", peopleIds: ["caio"] },
          ],
        }),
        names: new Map(),
      },
    });

    expect(await state()).toMatchObject({ status: "ready", stale });
  });

  it("has no choice yet without a reading, or with one that chose nothing", async () => {
    expect(await state()).toMatchObject({ status: "not_yet", droppedBank: null });

    mocks.latest.mockResolvedValue(storedRow({ ...FIXTURE_CHOICE_OUTPUT, bankChoice: null }));

    expect(await state()).toMatchObject({ status: "not_yet", droppedBank: null });
  });

  it("says when the chosen bank is no longer an option", async () => {
    mocks.latest.mockResolvedValue(storedRow());
    mocks.context.mockResolvedValue(context({ options: [{ id: "caixa", name: "Caixa" }] }));

    expect(await state()).toMatchObject({
      status: "not_yet",
      droppedBank: expect.objectContaining({ name: "Itaú", article: "o" }) as unknown,
    });
  });
});

describe("getBankChoicePageProps access record (ADR-0008)", () => {
  it("records one banks access, after the reads", async () => {
    const order: string[] = [];
    mocks.latest.mockImplementation(() => {
      order.push("read");
      return Promise.resolve(null);
    });
    mocks.record.mockImplementation(() => {
      order.push("record");
    });

    await getBankChoicePageProps(SESSION, NOW);

    expect(order).toEqual(["read", "record"]);
    expect(mocks.record).toHaveBeenCalledExactlyOnceWith(SESSION, "banks");
  });

  it.each([
    ["the bank context", mocks.context],
    ["the newest reading", mocks.latest],
  ])("records nothing when reading %s fails", async (_name, read) => {
    read.mockRejectedValue(new Error("read failed"));

    await expect(getBankChoicePageProps(SESSION, NOW)).rejects.toThrow("read failed");
    expect(mocks.record).not.toHaveBeenCalled();
  });
});

describe("getBankChoicePendingProps", () => {
  it("marks which member without an account is the viewer and records nothing", async () => {
    mocks.uncategorized.mockResolvedValue(7);
    mocks.members.mockResolvedValue([
      { userId: "user-1", name: "Ana" },
      { userId: "user-2", name: "Bia" },
    ]);

    await expect(getBankChoicePendingProps(SESSION, "aviso", NOW)).resolves.toEqual({
      uncategorized: 7,
      membersWithoutAccount: [
        { userId: "user-1", name: "Ana", isViewer: true },
        { userId: "user-2", name: "Bia", isViewer: false },
      ],
      unrecognizedNotice: "aviso",
    });
    expect(mocks.members).toHaveBeenCalledWith({ householdId: "household-1" }, {});
    expect(mocks.record).not.toHaveBeenCalled();
  });
});
