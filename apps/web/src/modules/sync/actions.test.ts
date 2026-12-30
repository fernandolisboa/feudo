import { beforeEach, describe, expect, it, vi } from "vitest";

const runHouseholdSyncNowMock = vi.hoisted(() => vi.fn());
const connectProviderMock = vi.hoisted(() => vi.fn());
const addConnectionMock = vi.hoisted(() => vi.fn());
const replaceItemMock = vi.hoisted(() => vi.fn());
const moveAccountMock = vi.hoisted(() => vi.fn());
const mergeAccountsMock = vi.hoisted(() => vi.fn());
const separateAccountsMock = vi.hoisted(() => vi.fn());
const askAgainMock = vi.hoisted(() => vi.fn());
const countHeldMock = vi.hoisted(() => vi.fn());
const acceptConsentMock = vi.hoisted(() => vi.fn());
const removeCredentialsMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/auth", async () => ({
  refuseOtherViewer: (
    await vi.importActual<typeof import("@/modules/auth/other-viewer")>(
      "@/modules/auth/other-viewer",
    )
  ).refuseOtherViewer,
}));
vi.mock("@/modules/households", async (importOriginal) => {
  const { refuseStaleScreen, t } = await importOriginal<typeof import("@/modules/households")>();
  return {
    refuseStaleScreen,
    t,
    requireHouseholdSession: () =>
      Promise.resolve({ userId: "user-1", householdId: "household-1" }),
  };
});
vi.mock("./repeated-accounts", () => ({
  mergeRepeatedAccounts: mergeAccountsMock,
  separateAccounts: separateAccountsMock,
  askAgainAboutAccounts: askAgainMock,
  countHeldAccount: countHeldMock,
}));
vi.mock("./service", () => ({
  createSyncDeps: () => ({}),
  runHouseholdSyncNow: runHouseholdSyncNowMock,
  connectProvider: connectProviderMock,
  addConnection: addConnectionMock,
  replaceConnectionItem: replaceItemMock,
  moveAccount: moveAccountMock,
  acceptConsent: acceptConsentMock,
  removeCredentials: removeCredentialsMock,
  MANUAL_SYNCS_PER_DAY: 3,
}));

import { initialActionState } from "@/lib/action-state";
import { t as households } from "@/modules/households";
import {
  acceptConsentAction,
  addConnectionAction,
  connectProviderAction,
  countHeldAccountAction,
  mergeRepeatedAccountsAction,
  moveAccountAction,
  replaceConnectionItemAction,
  separateAccountsAction,
  askAgainAboutAccountsAction,
  removeCredentialsAction,
  syncNowAction,
} from "./actions";
import { t } from "./strings";

const ACCOUNT_PAGES = ["/", "/financas", "/financas/contas"];

const ACCOUNT_ID = "5a0f4f0e-7e2d-4b59-8a3a-0a7a3a1f0001";
const OTHER_ID = "5a0f4f0e-7e2d-4b59-8a3a-0a7a3a1f0002";

function screenForm(fields: Record<string, string> = {}, householdId = "household-1") {
  const formData = new FormData();
  formData.set("householdId", householdId);
  formData.set("viewerId", "user-1");
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  return formData;
}

// A move names its destination in `householdId`, so it carries no stale-screen check.
function moveForm(fields: Record<string, string>) {
  const formData = new FormData();
  formData.set("accountId", ACCOUNT_ID);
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
  moveAccountMock.mockReset();
  mergeAccountsMock.mockReset();
  separateAccountsMock.mockReset();
  askAgainMock.mockReset();
  countHeldMock.mockReset();
  acceptConsentMock.mockReset();
  removeCredentialsMock.mockReset();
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
    connectProviderMock.mockResolvedValue({
      status: "ok",
      heldOut: [],
      tookOver: [],
      lookAlikes: [],
    });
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
      refused(`${t.errors.credentialsSavedBut} ${t.errors.reauthorizationRequiredPasteHere}`),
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

describe("a screen rendered for another person", () => {
  const fields = {
    consentId: "consent-1",
    clientId: "client-id",
    clientSecret: "client-secret",
    providerItemId: "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51",
    accepted: "on",
  };
  const removeCredentials = (_state: unknown, formData: FormData) =>
    removeCredentialsAction(formData.get("viewerId"));
  const actions = [
    ["acceptConsentAction", acceptConsentAction, acceptConsentMock],
    ["connectProviderAction", connectProviderAction, connectProviderMock],
    ["addConnectionAction", addConnectionAction, addConnectionMock],
    ["removeCredentialsAction", removeCredentials, removeCredentialsMock],
  ] as const;

  it.each(actions)(
    "%s calls nothing when someone else is signed in",
    async (_name, act, service) => {
      const formData = screenForm(fields);
      formData.set("viewerId", "user-2");

      const state = await act(initialActionState, formData);

      expect(state).toEqual({
        status: "error",
        message: "Outra pessoa entrou neste navegador. Recarregue a página.",
      });
      expect(service).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(actions)("%s calls nothing when the viewer is missing", async (_name, act, service) => {
    const formData = screenForm(fields);
    formData.delete("viewerId");

    const state = await act(initialActionState, formData);

    expect(state).toEqual({
      status: "error",
      message: "Confira os dados informados e tente novamente.",
    });
    expect(service).not.toHaveBeenCalled();
  });

  it("removes the credentials of the person on the screen", async () => {
    removeCredentialsMock.mockResolvedValue({ status: "ok" });

    expect((await removeCredentialsAction("user-1")).status).toBe("success");
    expect(removeCredentialsMock).toHaveBeenCalledOnce();
  });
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
      if (service === connectProviderMock && status === "already_connected") {
        continue;
      }
      service.mockResolvedValue({ status });
      const saved =
        service === connectProviderMock && status === "item_not_found"
          ? `${t.errors.credentialsSavedBut} `
          : "";

      expect(await action(initialActionState, screenForm(fields))).toEqual({
        status: "error",
        message: `${saved}${message}`,
        field: "providerItemId",
      });
    }
  });

  it.each([
    [...actions[0], `${t.errors.credentialsSavedBut} ${t.errors.stillLoading}`],
    [...actions[1], t.errors.stillLoading],
  ])("%s asks to wait for an item still being read", async (_name, action, service, message) => {
    service.mockResolvedValue({ status: "still_loading", credentialsSaved: true });

    expect(await action(initialActionState, screenForm(fields))).toEqual({
      status: "error",
      message,
      field: "providerItemId",
    });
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
    const none = { accounts: 0, investments: 0 };
    replaceItemMock.mockResolvedValue({
      status: "ok",
      closed: none,
      arrived: none,
      heldOut: [],
      tookOver: [],
      lookAlikes: [],
    });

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
    ["current_item", t.errors.currentItem],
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

describe("accounts already connected", () => {
  const itemId = "0d5c9f3e-1b7a-4c2e-9a10-3f6b2d8e4a51";
  const form = (extra: Record<string, string> = {}) =>
    screenForm({
      consentId: "consent-1",
      clientId: "client-id",
      clientSecret: "client-secret",
      providerItemId: itemId,
      accepted: "on",
      ...extra,
    });
  const add = (formData = form()) => addConnectionAction(initialActionState, formData);
  const joint = {
    accountName: "Conjunta",
    institutionName: "Itaú",
    personName: "Ana",
    isOwn: false,
  };
  const SAME =
    "Conjunta já está no Feudo pela conexão Itaú. Se ela foi refeita no Meu Pluggy, use Trocar Item ID nela, em Suas conexões: o que o Feudo reconhecer mantém categorias e marcações. Se não foi, marque a opção abaixo.";
  const WAY_BACK = "Se for outra conta, use Contar como outra conta, em Suas conexões.";

  it("names what is already connected and lets it be added by confirming", async () => {
    const refusal = {
      status: "same_connection",
      institutionName: "Itaú",
      accountNames: ["Conjunta"],
    };
    const confirmable = { itemId, confirmation: "leaveOut" };
    const message = SAME;
    const answer = "leaveOut";
    addConnectionMock.mockResolvedValue(refusal);
    connectProviderMock.mockResolvedValue({ ...refusal, credentialsSaved: true });

    expect(await add()).toEqual({
      status: "error",
      message,
      field: "providerItemId",
      confirmable,
    });
    expect(await connectProviderAction(initialActionState, form())).toEqual({
      status: "error",
      message: `${t.errors.credentialsSavedBut} ${message}`,
      field: "providerItemId",
      confirmable,
    });
    expect(addConnectionMock.mock.lastCall?.[0]).toMatchObject({ confirmation: undefined });
    expect(connectProviderMock.mock.lastCall?.[0]).toMatchObject({ confirmation: undefined });

    await add(form({ confirmation: answer }));
    await connectProviderAction(initialActionState, form({ confirmation: answer }));

    expect(addConnectionMock.mock.lastCall?.[0]).toMatchObject({ confirmation: answer });
    expect(connectProviderMock.mock.lastCall?.[0]).toMatchObject({ confirmation: answer });
  });

  it("names each repeated account once", async () => {
    addConnectionMock.mockResolvedValue({
      status: "same_connection",
      institutionName: "Itaú",
      accountNames: ["Conjunta", "Cartão", "Cartão"],
    });

    expect(await add()).toMatchObject({
      message: expect.stringContaining(
        "Conjunta e Cartão já estão no Feudo pela conexão Itaú.",
      ) as string,
    });
  });

  it.each([
    [
      "heldOut",
      false,
      `Conjunta já está na casa pela conexão de Ana e ficou fora, para não contar duas vezes. ${WAY_BACK}`,
    ],
    [
      "heldOut",
      true,
      `Conjunta já está no Feudo pela sua conexão Itaú e ficou fora, para não contar duas vezes. ${WAY_BACK}`,
    ],
    [
      "tookOver",
      false,
      "Conjunta passou a contar no lugar da mesma conta que Ana conectou. Aquela ficou fora, para não contar duas vezes.",
    ],
    [
      "tookOver",
      true,
      "Conjunta passou a contar no lugar da mesma conta na sua conexão Itaú. Aquela ficou fora, para não contar duas vezes.",
    ],
  ])("says what became of the copies (%s, own: %s)", async (kind, isOwn, sentence) => {
    addConnectionMock.mockResolvedValue({
      status: "ok",
      heldOut: [],
      tookOver: [],
      lookAlikes: [],
      [kind]: [{ ...joint, isOwn }],
    });

    expect(await add()).toEqual({
      status: "success",
      message: `Conexão adicionada. ${sentence}`,
    });
  });

  it("says the way back once for several accounts", async () => {
    addConnectionMock.mockResolvedValue({
      status: "ok",
      heldOut: [joint, { ...joint, accountName: "Cartão" }],
      tookOver: [],
      lookAlikes: [],
    });

    const state = await add();

    expect(state).toMatchObject({ status: "success" });
    expect("message" in state ? state.message.split(WAY_BACK) : []).toHaveLength(2);
  });

  it("asks before moving into a household holding it", async () => {
    const message = t.errors.alreadyInHousehold;
    const householdId = "2b0c5a52-6c1f-4a53-9d9e-0f3f8f0f6a11";
    const move = (extra: Record<string, string> = {}) =>
      moveAccountAction(initialActionState, moveForm({ householdId, ...extra }));
    moveAccountMock.mockResolvedValue({ status: "already_in_household", personName: "Ana" });

    expect(await move()).toEqual({
      status: "error",
      message: message.replaceAll("{person}", "Ana"),
      repeatedIn: householdId,
    });
    await move({ confirmation: "move" });

    expect(moveAccountMock.mock.lastCall?.[0]).toMatchObject({ confirmation: "move" });
  });

  describe("when one only looks like another account", () => {
    const said =
      "Conjunta parece ser a conta que Ana já conectou. Se for a mesma, está contando duas vezes: responda no aviso que aparece em Contas.";

    it("says so after adding a connection", async () => {
      addConnectionMock.mockResolvedValue({
        status: "ok",
        heldOut: [],
        tookOver: [],
        lookAlikes: [joint],
      });

      expect(await add()).toEqual({ status: "success", message: `Conexão adicionada. ${said}` });
    });

    it("names the person's own connection", async () => {
      addConnectionMock.mockResolvedValue({
        status: "ok",
        heldOut: [],
        tookOver: [],
        lookAlikes: [{ ...joint, isOwn: true }],
      });

      expect(await add()).toMatchObject({
        message: expect.stringContaining("parece ser a da sua conexão Itaú.") as string,
      });
    });

    it("stays on the wizard to say so", async () => {
      connectProviderMock.mockResolvedValue({
        status: "ok",
        heldOut: [],
        tookOver: [],
        lookAlikes: [joint],
      });

      expect(await connectProviderAction(initialActionState, form())).toEqual({
        status: "success",
        message: `Conexão adicionada. ${said}`,
      });
      expect(redirectMock).not.toHaveBeenCalled();
    });

    it("says so after a swap", async () => {
      const none = { accounts: 0, investments: 0 };
      replaceItemMock.mockResolvedValue({
        status: "ok",
        closed: none,
        arrived: none,
        heldOut: [],
        tookOver: [],
        lookAlikes: [joint],
      });

      expect(
        await replaceConnectionItemAction(
          initialActionState,
          screenForm({ connectionId: "conn-1", providerItemId: itemId, accepted: "on" }),
        ),
      ).toEqual({ status: "success", message: `Item ID trocado. ${said}` });
    });
  });

  it("stays on the wizard to say what stayed out", async () => {
    connectProviderMock.mockResolvedValue({
      status: "ok",
      heldOut: [joint],
      tookOver: [],
      lookAlikes: [],
    });

    const state = await connectProviderAction(initialActionState, form());

    expect(state.status).toBe("success");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("tells the wizard the credentials were saved for a connection already there", async () => {
    connectProviderMock.mockResolvedValue({
      status: "credentials_saved",
      institutionName: "Itaú",
    });

    expect(await connectProviderAction(initialActionState, form())).toEqual({
      status: "success",
      message: "Credenciais salvas. A conexão Itaú volta a sincronizar.",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/financas/contas");
  });

  it("counts what a swap closed and created, only the parts that are not zero", async () => {
    replaceItemMock.mockResolvedValue({
      status: "ok",
      closed: { accounts: 0, investments: 2 },
      arrived: { accounts: 1, investments: 1 },
      heldOut: [],
      tookOver: [],
      lookAlikes: [],
    });

    expect(
      await replaceConnectionItemAction(
        initialActionState,
        screenForm({ connectionId: "conn-1", providerItemId: itemId, accepted: "on" }),
      ),
    ).toEqual({
      status: "success",
      message:
        "Item ID trocado. O Feudo encerrou 2 investimentos. O Feudo criou 1 conta e 1 investimento, sem as marcações de reserva e de conta conjunta.",
    });
  });

  it("names the other connection that holds the new Item ID", async () => {
    replaceItemMock.mockResolvedValue({ status: "already_connected", institutionName: "Itaú" });

    expect(
      await replaceConnectionItemAction(
        initialActionState,
        screenForm({ connectionId: "conn-1", providerItemId: itemId, accepted: "on" }),
      ),
    ).toEqual({
      status: "error",
      message: t.errors.onAnotherConnection.replace("{institution}", "Itaú"),
      field: "providerItemId",
    });
  });
});

describe("answering about a repeated account", () => {
  const pair = { accountId: ACCOUNT_ID, otherAccountId: OTHER_ID };
  const held = {
    accountName: "Conjunta",
    personName: "Bia",
    institutionName: "Itaú",
    isOwn: false,
  };

  it.each([
    [mergeRepeatedAccountsAction, mergeAccountsMock],
    [separateAccountsAction, separateAccountsMock],
    [askAgainAboutAccountsAction, askAgainMock],
  ])("refuses a malformed pair and a screen of another household", async (action, service) => {
    const unknown = await action(initialActionState, screenForm({ accountId: "x" }));
    const stale = await action(initialActionState, screenForm(pair, "household-2"));

    expect(unknown).toEqual({ status: "error", message: t.errors.invalidInput });
    expect(stale.status).toBe("error");
    expect(service).not.toHaveBeenCalled();
  });

  it("tells the owner of the copy that left how to undo it", async () => {
    mergeAccountsMock.mockResolvedValue({ status: "ok", held: { ...held, isOwn: true } });

    expect(await mergeRepeatedAccountsAction(initialActionState, screenForm(pair))).toEqual({
      status: "success",
      message:
        "Conjunta, da sua conexão Itaú, ficou fora da casa. As marcações que só ela tinha passaram para a conta que ficou. Para desfazer, use Contar como outra conta, em Suas conexões.",
    });
  });

  it("says which copy left and who can undo it", async () => {
    mergeAccountsMock.mockResolvedValue({ status: "ok", held });

    expect(await mergeRepeatedAccountsAction(initialActionState, screenForm(pair))).toEqual({
      status: "success",
      message:
        "Conjunta, que Bia conectou em Itaú, ficou fora da casa. As marcações que só ela tinha passaram para a conta que ficou. Para desfazer, Bia usa Contar como outra conta, em Suas conexões.",
    });
    expect(mergeAccountsMock).toHaveBeenCalledWith(pair, expect.anything(), expect.anything());
  });

  it("notes that they are different accounts", async () => {
    separateAccountsMock.mockResolvedValue({ status: "ok" });

    expect(await separateAccountsAction(initialActionState, screenForm(pair))).toEqual({
      status: "success",
      message: "Anotado: são contas diferentes, e cada uma conta.",
    });
  });

  it("says the question comes back only if they still look alike", async () => {
    askAgainMock.mockResolvedValue({ status: "ok" });

    expect(await askAgainAboutAccountsAction(initialActionState, screenForm(pair))).toEqual({
      status: "success",
      message:
        "Pronto. Se elas ainda parecerem a mesma conta, a pergunta volta a aparecer no alto da página. Se as transações provarem que são a mesma, uma delas deixa de contar na próxima atualização.",
    });
  });

  it("counts a held out account again", async () => {
    countHeldMock.mockResolvedValue({ status: "ok", accountName: "Conjunta" });

    expect(
      await countHeldAccountAction(initialActionState, screenForm({ accountId: ACCOUNT_ID })),
    ).toEqual({ status: "success", message: "Conjunta voltou a contar na casa." });
  });

  it.each([
    [mergeRepeatedAccountsAction, mergeAccountsMock, t.repeated.changed],
    [separateAccountsAction, separateAccountsMock, t.repeated.changed],
    [askAgainAboutAccountsAction, askAgainMock, t.repeated.changed],
    [countHeldAccountAction, countHeldMock, t.errors.accountNotHeldOut],
  ])("tells a gone answer from a failed one", async (action, service, gone) => {
    service.mockResolvedValueOnce({ status: "not_found" });
    expect(await action(initialActionState, screenForm(pair))).toEqual({
      status: "error",
      message: gone,
    });
    service.mockResolvedValueOnce({ status: "failed" });
    expect(await action(initialActionState, screenForm(pair))).toEqual({
      status: "error",
      message: t.repeated.failed,
    });
  });
});
