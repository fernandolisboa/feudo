import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setHouseholdReserveMultiple: vi.fn(),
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
  setHouseholdReserveMultiple: mocks.setHouseholdReserveMultiple,
}));

import { updateReserveMultipleAction } from "./actions";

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
    name: "updateReserveMultipleAction",
    run: (householdId: string | undefined) =>
      updateReserveMultipleAction(idle, form({ reserveMultiple: "9" }, householdId)),
    service: mocks.setHouseholdReserveMultiple,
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
