import { beforeEach, describe, expect, it, vi } from "vitest";

const runHouseholdSyncNowMock = vi.hoisted(() => vi.fn());
const connectProviderMock = vi.hoisted(() => vi.fn());
const addConnectionMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", () => ({
  requireHouseholdSession: () => Promise.resolve({ userId: "user-1", householdId: "household-1" }),
}));
vi.mock("./service", () => ({
  createSyncDeps: () => ({}),
  runHouseholdSyncNow: runHouseholdSyncNowMock,
  connectProvider: connectProviderMock,
  addConnection: addConnectionMock,
  MANUAL_SYNCS_PER_DAY: 3,
}));

import { initialActionState } from "@/lib/action-state";
import { addConnectionAction, connectProviderAction, syncNowAction } from "./actions";
import { t } from "./strings";

const ACCOUNT_PAGES = ["/", "/financas", "/financas/contas"];

beforeEach(() => {
  runHouseholdSyncNowMock.mockReset();
  connectProviderMock.mockReset();
  addConnectionMock.mockReset();
  revalidatePathMock.mockClear();
  redirectMock.mockClear();
});

describe("syncNowAction", () => {
  it.each(["ok", "partial", "failed", "quota_exhausted"])(
    "revalidates the pages that show accounts when the outcome is %s",
    async (status) => {
      runHouseholdSyncNowMock.mockResolvedValue({ status });

      await syncNowAction();

      expect(revalidatePathMock.mock.calls.flat()).toEqual(ACCOUNT_PAGES);
    },
  );

  it("revalidates nothing when there is nothing to sync", async () => {
    runHouseholdSyncNowMock.mockResolvedValue({ status: "nothing_to_sync" });

    await syncNowAction();

    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("connectProviderAction", () => {
  it("revalidates the pages that show accounts before opening the first screen", async () => {
    connectProviderMock.mockResolvedValue({ status: "ok" });
    const formData = new FormData();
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
  const refused = { status: "error", message: t.errors.reauthorizationRequired };
  const form = () => {
    const formData = new FormData();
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
