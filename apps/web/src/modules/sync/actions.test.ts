import { beforeEach, describe, expect, it, vi } from "vitest";

const runHouseholdSyncNowMock = vi.hoisted(() => vi.fn());
const connectProviderMock = vi.hoisted(() => vi.fn());
const addConnectionMock = vi.hoisted(() => vi.fn());
const acceptConsentMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", async (importOriginal) => {
  const { refuseStaleScreen, t } = await importOriginal<typeof import("@/modules/households")>();
  return {
    refuseStaleScreen,
    t,
    requireHouseholdSession: () =>
      Promise.resolve({ userId: "user-1", householdId: "household-1" }),
  };
});
vi.mock("./service", () => ({
  createSyncDeps: () => ({}),
  runHouseholdSyncNow: runHouseholdSyncNowMock,
  connectProvider: connectProviderMock,
  addConnection: addConnectionMock,
  acceptConsent: acceptConsentMock,
  MANUAL_SYNCS_PER_DAY: 3,
}));

import { initialActionState } from "@/lib/action-state";
import { t as households } from "@/modules/households";
import {
  acceptConsentAction,
  addConnectionAction,
  connectProviderAction,
  syncNowAction,
} from "./actions";
import { t } from "./strings";

const ACCOUNT_PAGES = ["/", "/financas", "/financas/contas"];

function screenForm(fields: Record<string, string> = {}, householdId = "household-1") {
  const formData = new FormData();
  formData.set("householdId", householdId);
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  return formData;
}

beforeEach(() => {
  runHouseholdSyncNowMock.mockReset();
  connectProviderMock.mockReset();
  addConnectionMock.mockReset();
  acceptConsentMock.mockReset();
  revalidatePathMock.mockClear();
  redirectMock.mockClear();
});

describe("syncNowAction", () => {
  it.each(["ok", "partial", "failed", "quota_exhausted"])(
    "revalidates the pages that show accounts when the outcome is %s",
    async (status) => {
      runHouseholdSyncNowMock.mockResolvedValue({ status });

      await syncNowAction(initialActionState, screenForm());

      expect(revalidatePathMock.mock.calls.flat()).toEqual(ACCOUNT_PAGES);
    },
  );

  it("revalidates nothing when there is nothing to sync", async () => {
    runHouseholdSyncNowMock.mockResolvedValue({ status: "nothing_to_sync" });

    await syncNowAction(initialActionState, screenForm());

    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("connectProviderAction", () => {
  it("revalidates the pages that show accounts before opening the first screen", async () => {
    connectProviderMock.mockResolvedValue({ status: "ok" });
    const formData = screenForm();
    formData.set("consentId", "consent-1");
    formData.set("clientId", "client-id");
    formData.set("clientSecret", "client-secret");
    formData.set("providerItemId", "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51");

    await connectProviderAction(initialActionState, formData);

    expect(revalidatePathMock.mock.calls.flat()).toEqual(ACCOUNT_PAGES);
    expect(redirectMock).toHaveBeenCalledWith("/");
  });
});

describe("an authorization that expired", () => {
  const refused = {
    status: "error",
    message: t.errors.reauthorizationRequired,
    field: "providerItemId",
  };
  const form = () => {
    const formData = screenForm();
    formData.set("consentId", "consent-1");
    formData.set("clientId", "client-id");
    formData.set("clientSecret", "client-secret");
    formData.set("providerItemId", "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51");
    formData.set("accepted", "on");
    return formData;
  };

  it("is explained when connecting, and nothing is revalidated", async () => {
    connectProviderMock.mockResolvedValue({ status: "reauthorization_required" });

    expect(await connectProviderAction(initialActionState, form())).toEqual(refused);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("is explained when adding a connection", async () => {
    addConnectionMock.mockResolvedValue({ status: "reauthorization_required" });

    expect(await addConnectionAction(initialActionState, form())).toEqual(refused);
  });

  it("tells the person to add the new connection and delete the old one", () => {
    expect(t.errors.reauthorizationRequired).toContain("exclua a antiga");
    expect(t.syncNotices.causes.reauthorization_required).toContain("excluir a antiga");
  });
});

describe("a screen rendered for another household", () => {
  const fields = {
    consentId: "consent-1",
    clientId: "client-id",
    clientSecret: "client-secret",
    providerItemId: "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51",
    accepted: "on",
  };
  const actions = [
    ["acceptConsentAction", acceptConsentAction, acceptConsentMock],
    ["connectProviderAction", connectProviderAction, connectProviderMock],
    ["addConnectionAction", addConnectionAction, addConnectionMock],
    ["syncNowAction", syncNowAction, runHouseholdSyncNowMock],
  ] as const;

  it.each(actions)(
    "%s calls nothing when the household differs",
    async (_name, action, service) => {
      const state = await action(initialActionState, screenForm(fields, "household-2"));

      expect(state).toEqual({ status: "error", message: households.errors.householdChanged });
      expect(service).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(actions)(
    "%s calls nothing when the household is missing",
    async (_name, action, service) => {
      const formData = screenForm(fields);
      formData.delete("householdId");

      const state = await action(initialActionState, formData);

      expect(state).toEqual({ status: "error", message: households.errors.invalidInput });
      expect(service).not.toHaveBeenCalled();
    },
  );
});

describe("an error about the Item ID", () => {
  const fields = {
    consentId: "consent-1",
    clientId: "client-id",
    clientSecret: "client-secret",
    providerItemId: "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51",
    accepted: "on",
  };
  const actions = [
    ["connectProviderAction", connectProviderAction, connectProviderMock],
    ["addConnectionAction", addConnectionAction, addConnectionMock],
  ] as const;

  it.each(actions)(
    "%s names the field when the id is malformed",
    async (_name, action, service) => {
      const state = await action(
        initialActionState,
        screenForm({ ...fields, providerItemId: "not-an-item-id" }),
      );

      expect(state).toEqual({
        status: "error",
        message: t.errors.malformedItemId,
        field: "providerItemId",
      });
      expect(service).not.toHaveBeenCalled();
    },
  );

  it.each(actions)("%s names the field when the id is refused", async (_name, action, service) => {
    for (const [status, message] of [
      ["item_not_found", t.errors.itemNotFound],
      ["already_connected", t.errors.alreadyConnected],
    ] as const) {
      service.mockResolvedValue({ status });

      expect(await action(initialActionState, screenForm(fields))).toEqual({
        status: "error",
        message,
        field: "providerItemId",
      });
    }
  });

  it.each(actions)("%s keeps other errors off the field", async (_name, action, service) => {
    service.mockResolvedValue({ status: "rate_limited" });

    expect(await action(initialActionState, screenForm(fields))).toEqual({
      status: "error",
      message: t.errors.rateLimited,
    });
  });
});
