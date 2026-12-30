import { beforeEach, describe, expect, it, vi } from "vitest";
import { BANK_PROFILE_CRITERIA, DEFAULT_WEIGHT_LEVELS } from "@feudo/core";

const mocks = vi.hoisted(() => ({
  setHouseholdCriteriaWeights: vi.fn(),
  setHouseholdAccountTypeFilter: vi.fn(),
  resetHouseholdCriteriaWeights: vi.fn(),
  saveCriterionOverride: vi.fn(),
  removeCriterionOverride: vi.fn(),
  saveAccountTypeOverride: vi.fn(),
  removeAccountTypeOverride: vi.fn(),
  getViewerRole: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  requireHouseholdSession: () =>
    Promise.resolve({ userId: "user-1", householdId: "household-active" }),
  getViewerRole: mocks.getViewerRole,
}));
vi.mock("./service", () => mocks);

import {
  resetCriteriaWeightsAction,
  resolveAccountTypeOverrideAction,
  resolveCriterionOverrideAction,
  saveAccountTypeOverrideAction,
  saveCriterionOverrideAction,
  updateAccountTypeFilterAction,
  updateComparisonSettingsAction,
} from "./actions";

const idle = { status: "idle" } as const;
const CHANGED =
  "Esta tela é de uma casa que não está mais aberta aqui, então nada foi feito. Recarregue a página para ver a casa atual.";

function form(entries: Record<string, string>, householdId: string | undefined): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  if (householdId !== undefined) {
    formData.set("householdId", householdId);
  }
  return formData;
}

const WEIGHTS = {
  ...Object.fromEntries(
    BANK_PROFILE_CRITERIA.map((criterion) => [criterion, String(DEFAULT_WEIGHT_LEVELS[criterion])]),
  ),
  candidateCount: "3",
  proConMinDifference: "10",
};
const CORRECTION = { institutionId: "nubank", seenReviewedAt: "2026-10-02", sourceUrl: "" };

const actions = [
  {
    name: "updateComparisonSettingsAction",
    run: (householdId: string | undefined) =>
      updateComparisonSettingsAction(idle, form(WEIGHTS, householdId)),
    service: mocks.setHouseholdCriteriaWeights,
  },
  {
    name: "updateAccountTypeFilterAction",
    run: (householdId: string | undefined) =>
      updateAccountTypeFilterAction(
        idle,
        form({ jointInvestment: "optional", mei: "optional" }, householdId),
      ),
    service: mocks.setHouseholdAccountTypeFilter,
  },
  {
    name: "resetCriteriaWeightsAction",
    run: (householdId: string | undefined) => resetCriteriaWeightsAction(householdId ?? ""),
    service: mocks.resetHouseholdCriteriaWeights,
  },
  {
    name: "saveCriterionOverrideAction",
    run: (householdId: string | undefined) =>
      saveCriterionOverrideAction(
        idle,
        form({ ...CORRECTION, criterion: "fees", score: "40", note: "Nota." }, householdId),
      ),
    service: mocks.saveCriterionOverride,
  },
  {
    name: "resolveCriterionOverrideAction",
    run: (householdId: string | undefined) =>
      resolveCriterionOverrideAction(
        householdId ?? "",
        "nubank",
        "fees",
        "useReference",
        "2026-10-02",
      ),
    service: mocks.removeCriterionOverride,
  },
  {
    name: "saveAccountTypeOverrideAction",
    run: (householdId: string | undefined) =>
      saveAccountTypeOverrideAction(
        idle,
        form({ ...CORRECTION, accountType: "joint", offered: "true", note: "Nota." }, householdId),
      ),
    service: mocks.saveAccountTypeOverride,
  },
  {
    name: "resolveAccountTypeOverrideAction",
    run: (householdId: string | undefined) =>
      resolveAccountTypeOverrideAction(
        householdId ?? "",
        "nubank",
        "joint",
        "useReference",
        "2026-10-02",
      ),
    service: mocks.removeAccountTypeOverride,
  },
];

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset().mockResolvedValue({ status: "ok", suggestedCount: 0 });
  }
  mocks.getViewerRole.mockResolvedValue("owner");
});

describe.each(actions)("$name", ({ run, service }) => {
  it("does nothing when the screen's household is no longer the active one", async () => {
    expect(await run("household-other")).toEqual({ status: "error", message: CHANGED });
    expect(service).not.toHaveBeenCalled();
    expect(mocks.getViewerRole).not.toHaveBeenCalled();
  });

  it.each([undefined, "  "])("refuses a missing or blank household id (%j)", async (id) => {
    expect(await run(id)).toEqual({
      status: "error",
      message: "Confira os dados informados e tente novamente.",
    });
    expect(service).not.toHaveBeenCalled();
  });

  it("acts when the screen's household is the active one, scoped by the session", async () => {
    await run("household-active");

    expect(service).toHaveBeenCalledOnce();
    expect(JSON.stringify(service.mock.calls[0])).toContain("household-active");
  });
});
