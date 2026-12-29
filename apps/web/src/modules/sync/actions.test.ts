import { beforeEach, describe, expect, it, vi } from "vitest";

const runHouseholdSyncNowMock = vi.hoisted(() => vi.fn());
const connectProviderMock = vi.hoisted(() => vi.fn());
const addConnectionMock = vi.hoisted(() => vi.fn());
const replaceItemMock = vi.hoisted(() => vi.fn());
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
  replaceConnectionItem: replaceItemMock,
  acceptConsent: acceptConsentMock,
  MANUAL_SYNCS_PER_DAY: 3,
}));

import { initialActionState } from "@/lib/action-state";
import { t as households } from "@/modules/households";
import {
  acceptConsentAction,
  addConnectionAction,
  connectProviderAction,
  replaceConnectionItemAction,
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
  replaceItemMock.mockReset();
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
  const refused = (message: string) => ({
    status: "error",
    message,
    field: "providerItemId",
  });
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

    expect(await connectProviderAction(initialActionState, form())).toEqual(
      refused(t.errors.reauthorizationRequiredPasteHere),
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("is explained when adding a connection", async () => {
    addConnectionMock.mockResolvedValue({ status: "reauthorization_required" });

    expect(await addConnectionAction(initialActionState, form())).toEqual(
      refused(t.errors.reauthorizationRequired),
    );
  });

  it("points the person to replacing the Item ID", () => {
    expect(t.errors.reauthorizationRequired).toContain("use Trocar Item ID em Suas conexões");
    expect(t.syncNotices.causes.reauthorization_required).toContain(
      "essa pessoa precisa usar Trocar Item ID em Suas conexões",
    );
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

describe("replaceConnectionItemAction", () => {
  const itemId = "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51";
  const form = (providerItemId = itemId) =>
    screenForm({ connectionId: "conn-1", providerItemId, accepted: "on" });
  const run = (formData = form()) => replaceConnectionItemAction(initialActionState, formData);

  it("replaces the item and refreshes every screen showing its accounts", async () => {
    replaceItemMock.mockResolvedValue({ status: "ok" });

    expect(await run()).toEqual({
      status: "success",
      message: t.connections.replaceItemDialog.replaced,
    });
    expect(replaceItemMock.mock.calls[0]?.[0]).toEqual({
      connectionId: "conn-1",
      providerItemId: itemId,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/", "layout");
  });

  it("refuses without the consent ticked and calls nothing", async () => {
    const unticked = form();
    unticked.delete("accepted");

    expect(await run(unticked)).toEqual({ status: "error", message: t.errors.invalidInput });
    expect(replaceItemMock).not.toHaveBeenCalled();
  });

  it("names the field when the id is malformed", async () => {
    expect(await run(form("not-an-item-id"))).toEqual({
      status: "error",
      message: t.errors.malformedItemId,
      field: "providerItemId",
    });
    expect(replaceItemMock).not.toHaveBeenCalled();
  });

  it.each([
    ["item_not_found", t.errors.itemNotFound],
    ["already_connected", t.errors.alreadyConnected],
    ["reauthorization_required", t.errors.reauthorizationRequiredPasteHere],
    ["still_loading", t.errors.stillLoading],
    ["different_accounts", t.errors.differentAccounts],
  ])("puts %s on the field", async (status, message) => {
    replaceItemMock.mockResolvedValue({ status });

    expect(await run()).toEqual({ status: "error", message, field: "providerItemId" });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each([
    ["not_found", t.errors.connectionNotFound],
    ["no_credentials", t.errors.noCredentials],
    ["credentials_unreadable", t.errors.credentialsUnreadable],
    ["rate_limited", t.errors.rateLimited],
    ["invalid_credentials", t.errors.invalidCredentials],
    ["provider_unavailable", t.errors.providerUnavailable],
    ["failed", t.errors.connectFailed],
  ])("keeps %s off the field", async (status, message) => {
    replaceItemMock.mockResolvedValue({ status });

    expect(await run()).toEqual({ status: "error", message });
  });
});
