import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  requestAccountDeletion: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  getCurrentSession: mocks.getCurrentSession,
  getEmailSender: () => ({}),
  readAuthBaseUrl: () => "http://localhost:3000",
}));
vi.mock("./service", () => ({ requestAccountDeletion: mocks.requestAccountDeletion }));

import { requestAccountDeletionAction } from "./actions";

beforeEach(() => {
  mocks.getCurrentSession.mockReset().mockResolvedValue({ userId: "user-1" });
  mocks.requestAccountDeletion.mockReset().mockResolvedValue({ status: "ok" });
});

describe("requestAccountDeletionAction", () => {
  it.each([
    ["user-2", "Outra pessoa entrou neste navegador. Recarregue a página."],
    ["", "Confira os dados informados e tente novamente."],
  ])("deletes nothing for a screen rendered for %j", async (viewerId, message) => {
    expect(await requestAccountDeletionAction(viewerId)).toEqual({ status: "error", message });
    expect(mocks.requestAccountDeletion).not.toHaveBeenCalled();
  });

  it("asks for the deletion of the person on screen", async () => {
    await expect(requestAccountDeletionAction("user-1")).rejects.toThrow("NEXT_REDIRECT:");
    expect(mocks.requestAccountDeletion).toHaveBeenCalledOnce();
  });
});
