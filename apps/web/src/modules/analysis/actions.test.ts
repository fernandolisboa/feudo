import { beforeEach, describe, expect, it, vi } from "vitest";

const requireHouseholdSessionMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ userId: "user-1", householdId: "household-1" }),
);
const getViewerRoleMock = vi.hoisted(() => vi.fn().mockResolvedValue("owner"));
const runOnDemandAnalysisMock = vi.hoisted(() => vi.fn());
const saveAiSettingsMock = vi.hoisted(() => vi.fn());
const runCategorySuggestionsMock = vi.hoisted(() => vi.fn());
const removeAiKeyMock = vi.hoisted(() => vi.fn());
const readAiProviderNameMock = vi.hoisted(() => vi.fn().mockReturnValue("anthropic"));
const readEncryptionKeyMock = vi.hoisted(() =>
  vi.fn().mockReturnValue("unit-test-encryption-key-with-at-least-32-chars"),
);
const createAiProviderMock = vi.hoisted(() => vi.fn().mockReturnValue({}));
const revalidatePathMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/households")>()),
  requireHouseholdSession: requireHouseholdSessionMock,
  getViewerRole: getViewerRoleMock,
  canManageHouseholdSettings: (role: string) => role === "owner" || role === "admin",
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./service", () => ({
  ON_DEMAND_ANALYSES_PER_DAY: 3,
  runOnDemandAnalysis: runOnDemandAnalysisMock,
}));
vi.mock("./category-suggestions", () => ({
  runCategorySuggestions: runCategorySuggestionsMock,
}));
vi.mock("./ai-settings", () => ({
  saveAiSettings: saveAiSettingsMock,
  removeAiKey: removeAiKeyMock,
}));
vi.mock("./env", () => ({
  readAiProviderName: readAiProviderNameMock,
  readEncryptionKey: readEncryptionKeyMock,
}));
vi.mock("./provider", () => ({ createAiProvider: createAiProviderMock }));

import { initialActionState } from "@/lib/action-state";
import {
  removeAiKeyAction,
  requestAnalysisAction,
  requestCategorySuggestionsAction,
  saveAiSettingsAction,
} from "./actions";
import { t } from "./strings";

beforeEach(() => {
  requireHouseholdSessionMock.mockClear();
  getViewerRoleMock.mockReset().mockResolvedValue("owner");
  runOnDemandAnalysisMock.mockReset();
  saveAiSettingsMock.mockReset();
  removeAiKeyMock.mockReset();
  readAiProviderNameMock.mockReset().mockReturnValue("anthropic");
  readEncryptionKeyMock
    .mockReset()
    .mockReturnValue("unit-test-encryption-key-with-at-least-32-chars");
  createAiProviderMock.mockReset().mockReturnValue({});
  revalidatePathMock.mockClear();
});

function formDataWith(entries: Record<string, string>): FormData {
  const formData = new FormData();
  formData.set("householdId", "household-1");
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  return formData;
}

const VALID = {
  apiKey: "",
  monthlyFamily: "opus",
  onDemandFamily: "sonnet",
  categorySuggestionFamily: "haiku",
};

describe("saveAiSettingsAction", () => {
  it("rejects a key with no sk-ant- prefix before reaching the session or the service", async () => {
    const result = await saveAiSettingsAction(
      initialActionState,
      formDataWith({ ...VALID, apiKey: "not-a-key" }),
    );

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.invalidInput });
    expect(requireHouseholdSessionMock).not.toHaveBeenCalled();
    expect(saveAiSettingsMock).not.toHaveBeenCalled();
  });

  it("rejects a member before reaching the service", async () => {
    getViewerRoleMock.mockResolvedValue("member");

    const result = await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.notAllowed });
    expect(saveAiSettingsMock).not.toHaveBeenCalled();
  });

  it("allows an admin to save", async () => {
    getViewerRoleMock.mockResolvedValue("admin");
    saveAiSettingsMock.mockResolvedValue({ status: "ok" });

    const result = await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(result).toEqual({ status: "success", message: t.aiSettings.outcomes.saved });
  });

  it("reports unavailable instead of reaching the service when the AI provider is off", async () => {
    createAiProviderMock.mockReturnValue(null);

    const result = await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.unavailable });
    expect(saveAiSettingsMock).not.toHaveBeenCalled();
  });

  it("reports unavailable instead of throwing when ENCRYPTION_KEY is missing", async () => {
    readEncryptionKeyMock.mockImplementation(() => {
      throw new Error("missing");
    });

    const result = await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.unavailable });
    expect(saveAiSettingsMock).not.toHaveBeenCalled();
  });

  it("passes a blank key as 'keep the current one' to the service", async () => {
    saveAiSettingsMock.mockResolvedValue({ status: "ok" });

    await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(saveAiSettingsMock).toHaveBeenCalledWith(
      { householdId: "household-1" },
      {},
      {},
      "unit-test-encryption-key-with-at-least-32-chars",
      {
        apiKey: null,
        monthlyFamily: "opus",
        onDemandFamily: "sonnet",
        categorySuggestionFamily: "haiku",
        updatedByUserId: "user-1",
      },
    );
  });

  it("passes a new key through to the service and revalidates on success", async () => {
    saveAiSettingsMock.mockResolvedValue({ status: "ok" });

    const result = await saveAiSettingsAction(
      initialActionState,
      formDataWith({ ...VALID, apiKey: "sk-ant-new-key" }),
    );

    expect(result).toEqual({ status: "success", message: t.aiSettings.outcomes.saved });
    expect(saveAiSettingsMock).toHaveBeenCalledWith(
      { householdId: "household-1" },
      {},
      {},
      "unit-test-encryption-key-with-at-least-32-chars",
      expect.objectContaining({ apiKey: "sk-ant-new-key" }),
    );
    expect(revalidatePathMock.mock.calls.flat()).toEqual(["/configuracoes/ia", "/analises", "/"]);
  });

  it("reports an invalid key from the service without revalidating", async () => {
    saveAiSettingsMock.mockResolvedValue({ status: "invalid_key" });

    const result = await saveAiSettingsAction(
      initialActionState,
      formDataWith({ ...VALID, apiKey: "sk-ant-bad" }),
    );

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.invalidKey });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("reports the service's own failed outcome", async () => {
    saveAiSettingsMock.mockResolvedValue({ status: "failed" });

    const result = await saveAiSettingsAction(initialActionState, formDataWith(VALID));

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.failed });
  });

  it("reports the service's own rate_limited outcome", async () => {
    saveAiSettingsMock.mockResolvedValue({ status: "rate_limited" });

    const result = await saveAiSettingsAction(
      initialActionState,
      formDataWith({ ...VALID, apiKey: "sk-ant-new-key" }),
    );

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.rateLimited });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("removeAiKeyAction", () => {
  it("rejects a member", async () => {
    getViewerRoleMock.mockResolvedValue("member");

    const result = await removeAiKeyAction("household-1");

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.notAllowed });
    expect(removeAiKeyMock).not.toHaveBeenCalled();
  });

  it("removes the key for an admin and revalidates", async () => {
    getViewerRoleMock.mockResolvedValue("admin");
    removeAiKeyMock.mockResolvedValue({ status: "ok" });

    const result = await removeAiKeyAction("household-1");

    expect(result).toEqual({ status: "success", message: t.aiSettings.outcomes.removed });
    expect(removeAiKeyMock).toHaveBeenCalledWith({ householdId: "household-1" }, {}, "user-1");
    expect(revalidatePathMock).toHaveBeenCalledWith("/configuracoes/ia");
  });

  it("reports failed instead of throwing", async () => {
    removeAiKeyMock.mockResolvedValue({ status: "failed" });

    const result = await removeAiKeyAction("household-1");

    expect(result).toEqual({ status: "error", message: t.aiSettings.outcomes.failed });
  });
});

describe("requestAnalysisAction", () => {
  it("explains that the last closed month is before the start of calculations", async () => {
    runOnDemandAnalysisMock.mockResolvedValue({ status: "before_start" });

    const result = await requestAnalysisAction(initialActionState, formDataWith({}));

    expect(result).toEqual({ status: "info", message: t.outcomes.beforeStart });
  });
});

describe("requestAnalysisAction on a key Anthropic turns away", () => {
  it.each([
    ["key_rejected", "error", t.outcomes.keyRejected],
    ["no_credit", "error", t.outcomes.noCredit],
    ["key_cooldown", "info", t.outcomes.keyCooldown],
  ])("explains %s and points at the AI settings", async (status, tone, message) => {
    runOnDemandAnalysisMock.mockResolvedValue({ status });

    expect(await requestAnalysisAction(initialActionState, formDataWith({}))).toEqual({
      status: tone,
      message,
      settingsLink: true,
    });
  });
});

describe("requestCategorySuggestionsAction on a key Anthropic turns away", () => {
  it.each([
    ["key_rejected", "error", t.categorySuggestions.outcomes.keyRejected],
    ["no_credit", "error", t.categorySuggestions.outcomes.noCredit],
    ["key_cooldown", "info", t.outcomes.keyCooldown],
  ])("explains %s and points at the AI settings", async (status, tone, message) => {
    runCategorySuggestionsMock.mockResolvedValue({ status });

    expect(await requestCategorySuggestionsAction(initialActionState, formDataWith({}))).toEqual({
      status: tone,
      message,
      settingsLink: true,
    });
  });
});

describe("requestAnalysisAction after a reading ran", () => {
  it.each(["ok", "failed"])("revalidates every screen that shows it when %s", async (status) => {
    runOnDemandAnalysisMock.mockResolvedValue({ status });

    await requestAnalysisAction(initialActionState, formDataWith({}));

    expect(revalidatePathMock.mock.calls.flat()).toEqual(["/", "/analises"]);
  });
});

describe("requestAnalysisAction", () => {
  it.each([
    [["Bia"], "A análise espera Bia aceitar os termos novos. É só abrir o Feudo e aceitar."],
    [
      ["Ana", "Bia", "Caio"],
      "A análise espera Ana, Bia e Caio aceitarem os termos novos. É só abrir o Feudo e aceitar.",
    ],
  ])("names who still has to accept: %j", async (names, message) => {
    runOnDemandAnalysisMock.mockResolvedValue({ status: "awaiting_terms", names });

    expect(await requestAnalysisAction(initialActionState, formDataWith({}))).toEqual({
      status: "info",
      message,
    });
  });

  it("does not tell an owner who is leaving to accept", async () => {
    runOnDemandAnalysisMock.mockResolvedValue({ status: "awaiting_deletion", names: ["Bia"] });

    expect(await requestAnalysisAction(initialActionState, formDataWith({}))).toEqual({
      status: "info",
      message: "A análise espera a exclusão do cadastro de Bia terminar.",
    });
  });

  it("answers a readable error when the input breaks the contract", async () => {
    runOnDemandAnalysisMock.mockResolvedValue({ status: "invalid_input" });

    expect(await requestAnalysisAction(initialActionState, formDataWith({}))).toEqual({
      status: "error",
      message: t.outcomes.invalidInput,
    });
  });
});
