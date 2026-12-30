import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runOnDemandAnalysis: vi.fn(),
  runCategorySuggestions: vi.fn(),
  saveAiSettings: vi.fn(),
  removeAiKey: vi.fn(),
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
vi.mock("./service", () => ({
  ON_DEMAND_ANALYSES_PER_DAY: 3,
  runOnDemandAnalysis: mocks.runOnDemandAnalysis,
}));
vi.mock("./category-suggestions", () => ({
  runCategorySuggestions: mocks.runCategorySuggestions,
}));
vi.mock("./ai-settings", () => ({
  saveAiSettings: mocks.saveAiSettings,
  removeAiKey: mocks.removeAiKey,
}));
vi.mock("./env", () => ({
  readAiProviderName: () => "anthropic",
  readEncryptionKey: () => "unit-test-encryption-key-with-at-least-32-chars",
}));
vi.mock("./provider", () => ({ createAiProvider: () => ({}) }));

import {
  removeAiKeyAction,
  requestAnalysisAction,
  requestCategorySuggestionsAction,
  saveAiSettingsAction,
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

const actions = [
  {
    name: "requestAnalysisAction",
    run: (householdId: string | undefined) => requestAnalysisAction(idle, form({}, householdId)),
    service: mocks.runOnDemandAnalysis,
  },
  {
    name: "requestCategorySuggestionsAction",
    run: (householdId: string | undefined) =>
      requestCategorySuggestionsAction(idle, form({}, householdId)),
    service: mocks.runCategorySuggestions,
  },
  {
    name: "saveAiSettingsAction",
    run: (householdId: string | undefined) =>
      saveAiSettingsAction(
        idle,
        form(
          {
            apiKey: "",
            monthlyFamily: "opus",
            onDemandFamily: "sonnet",
            categorySuggestionFamily: "haiku",
          },
          householdId,
        ),
      ),
    service: mocks.saveAiSettings,
  },
  {
    name: "removeAiKeyAction",
    run: (householdId: string | undefined) => removeAiKeyAction(householdId ?? ""),
    service: mocks.removeAiKey,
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
