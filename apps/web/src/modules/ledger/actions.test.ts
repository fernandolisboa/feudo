import { beforeEach, describe, expect, it, vi } from "vitest";

const requireHouseholdSessionMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ userId: "user-1", householdId: "household-1" }),
);
const confirmAllLinksMock = vi.hoisted(() => vi.fn());
const dismissFixedSuggestionMock = vi.hoisted(() => vi.fn());
const categorizeTransactionMock = vi.hoisted(() => vi.fn());
const addSubcategoryMock = vi.hoisted(() => vi.fn());
const changeSubcategoryKindMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/households", async () => ({
  refuseStaleScreen: (
    await vi.importActual<typeof import("@/modules/households/stale-screen")>(
      "@/modules/households/stale-screen",
    )
  ).refuseStaleScreen,
  requireHouseholdSession: requireHouseholdSessionMock,
  householdScope: (session: { householdId: string }) => ({ householdId: session.householdId }),
}));
vi.mock("./categorization-service", () => ({
  addSubcategory: addSubcategoryMock,
  categorizeTransaction: categorizeTransactionMock,
  changeSubcategoryKind: changeSubcategoryKindMock,
  dismissFixedSuggestion: dismissFixedSuggestionMock,
}));
vi.mock("./transaction-link-service", () => ({
  confirmAllLinks: confirmAllLinksMock,
  confirmLink: vi.fn(),
  dismissLink: vi.fn(),
  undoLink: vi.fn(),
}));

import {
  addSubcategoryAction,
  categorizeTransactionAction,
  changeSubcategoryKindAction,
  confirmAllLinksAction,
  dismissFixedSuggestionAction,
} from "./actions";
import { t } from "./strings";

function formDataWith(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  return formData;
}

const BASE_FIELDS = {
  kind: "offset",
  debitTransactionIds: "d1,d2",
  creditTransactionIds: "c1,c2",
};

beforeEach(() => {
  requireHouseholdSessionMock.mockClear();
  confirmAllLinksMock.mockReset();
  revalidatePathMock.mockClear();
});

describe("confirmAllLinksAction feedback", () => {
  it("reports every pair linked when all requested pairs are confirmed", async () => {
    confirmAllLinksMock.mockResolvedValue({
      status: "ok",
      confirmedCount: 2,
      requestedCount: 2,
      interrupted: false,
    });

    const result = await confirmAllLinksAction({ status: "idle" }, formDataWith(BASE_FIELDS));

    expect(result).toEqual({
      status: "success",
      message: t.links.confirmedMany.replace("{count}", "2"),
    });
  });

  it("reports a single pair with the singular copy when only one is requested and confirmed", async () => {
    confirmAllLinksMock.mockResolvedValue({
      status: "ok",
      confirmedCount: 1,
      requestedCount: 1,
      interrupted: false,
    });

    const result = await confirmAllLinksAction(
      { status: "idle" },
      formDataWith({ ...BASE_FIELDS, debitTransactionIds: "d1", creditTransactionIds: "c1" }),
    );

    expect(result).toEqual({ status: "success", message: t.links.confirmedOne });
  });

  it("names how many of how many landed, and that the rest are gone, on a partial confirm", async () => {
    confirmAllLinksMock.mockResolvedValue({
      status: "ok",
      confirmedCount: 1,
      requestedCount: 2,
      interrupted: false,
    });

    const result = await confirmAllLinksAction({ status: "idle" }, formDataWith(BASE_FIELDS));

    expect(result).toEqual({
      status: "success",
      message: t.links.confirmedPartial.replace("{confirmed}", "1").replace("{requested}", "2"),
    });
  });

  it("tells the member to try again for the rest, not that they are gone, when the batch was interrupted", async () => {
    confirmAllLinksMock.mockResolvedValue({
      status: "ok",
      confirmedCount: 1,
      requestedCount: 2,
      interrupted: true,
    });

    const result = await confirmAllLinksAction({ status: "idle" }, formDataWith(BASE_FIELDS));

    expect(result).toEqual({
      status: "success",
      message: t.links.confirmedInterrupted.replace("{confirmed}", "1").replace("{requested}", "2"),
    });
  });

  it("uses the plural not-found copy, not the single-pair one, once nothing is left to confirm", async () => {
    confirmAllLinksMock.mockResolvedValue({ status: "not_found" });

    const result = await confirmAllLinksAction({ status: "idle" }, formDataWith(BASE_FIELDS));

    expect(result).toEqual({ status: "error", message: t.errors.linksNotFound });
  });
});

describe("categorizeTransactionAction rule text", () => {
  it.each([
    ["Pix enviado", t.errors.genericPattern],
    ["ab", t.errors.invalidPattern.replace("{min}", "3").replace("{max}", "80")],
  ])("explains why %j is refused", async (pattern, message) => {
    const result = await categorizeTransactionAction(
      { status: "idle" },
      formDataWith({
        transactionId: "tx-1",
        subcategory: "product:housing.condo",
        createRule: "on",
        pattern,
        direction: "debit",
      }),
    );

    expect(result).toEqual({ status: "error", message });
    expect(requireHouseholdSessionMock).not.toHaveBeenCalled();
  });
});

describe("dismissFixedSuggestionAction", () => {
  it("refuses an unknown subcategory before reading the session", async () => {
    const result = await dismissFixedSuggestionAction(
      { status: "idle" },
      formDataWith({ subcategory: "product:nope" }),
    );

    expect(result).toEqual({ status: "error", message: t.errors.invalidInput });
    expect(requireHouseholdSessionMock).not.toHaveBeenCalled();
    expect(dismissFixedSuggestionMock).not.toHaveBeenCalled();
  });

  it("dismisses for the session's household and refreshes the screens", async () => {
    dismissFixedSuggestionMock.mockResolvedValue({ status: "ok" });

    const result = await dismissFixedSuggestionAction(
      { status: "idle" },
      formDataWith({ subcategory: "product:food.groceries", householdId: "household-1" }),
    );

    expect(result.status).toBe("success");
    expect(dismissFixedSuggestionMock).toHaveBeenCalledWith(
      { type: "product", id: "food.groceries" },
      { userId: "user-1", householdId: "household-1" },
      {},
    );
    expect(revalidatePathMock).toHaveBeenCalled();
  });
});

describe("categorizeTransactionAction on a linked transaction", () => {
  it("says so and refreshes the screens, so a stale one shows the link", async () => {
    categorizeTransactionMock.mockResolvedValue({ status: "linked" });

    const result = await categorizeTransactionAction(
      { status: "idle" },
      formDataWith({ transactionId: "tx-1", subcategory: "product:food.groceries" }),
    );

    expect(result).toEqual({ status: "error", message: t.errors.linked });
    expect(revalidatePathMock).toHaveBeenCalled();
  });
});

const REFUSALS = {
  householdChanged:
    "Esta tela é de uma casa que não está mais aberta aqui, então nada foi feito. Recarregue a página para ver a casa atual.",
  invalidInput: "Confira os dados informados e tente novamente.",
};

type ScreenWrite = {
  name: string;
  action: typeof addSubcategoryAction;
  service: typeof addSubcategoryMock;
  fields: Record<string, string>;
};

describe.each<ScreenWrite>([
  {
    name: "addSubcategoryAction",
    action: addSubcategoryAction,
    service: addSubcategoryMock,
    fields: { categoryId: "shopping", name: "Presentes", kind: "variable" },
  },
  {
    name: "changeSubcategoryKindAction",
    action: changeSubcategoryKindAction,
    service: changeSubcategoryKindMock,
    fields: { subcategory: "product:food.groceries", kind: "fixed" },
  },
  {
    name: "dismissFixedSuggestionAction",
    action: dismissFixedSuggestionAction,
    service: dismissFixedSuggestionMock,
    fields: { subcategory: "product:food.groceries" },
  },
  {
    name: "categorizeTransactionAction saving a rule",
    action: categorizeTransactionAction,
    service: categorizeTransactionMock,
    fields: {
      transactionId: "tx-1",
      subcategory: "product:food.groceries",
      createRule: "on",
      pattern: "mercado",
      direction: "debit",
    },
  },
])("$name from a screen of another household", ({ action, service, fields }) => {
  beforeEach(() => {
    service.mockReset();
    service.mockResolvedValue({ status: "ok" });
  });

  it.each([
    ["another household's id", { householdId: "household-2" }, "householdChanged"],
    ["no household id", {}, "invalidInput"],
  ] as const)("refuses %s and writes nothing", async (_case, extra, message) => {
    const result = await action({ status: "idle" }, formDataWith({ ...fields, ...extra }));

    expect(result).toEqual({ status: "error", message: REFUSALS[message] });
    expect(service).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("writes when the screen is the active household's", async () => {
    const result = await action(
      { status: "idle" },
      formDataWith({ ...fields, householdId: "household-1" }),
    );

    expect(result.status).toBe("success");
    expect(service).toHaveBeenCalledOnce();
  });
});
